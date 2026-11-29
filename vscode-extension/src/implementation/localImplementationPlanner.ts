import path from 'node:path';
import { createHash } from 'node:crypto';

export type ImplementationEligibility = 'READY_TO_APPLY' | 'NEEDS_ADAPTATION' | 'NOT_APPLICABLE';

export interface AcceptedFullSolution { readonly matchType: 'FULL'; readonly accepted: true; readonly reusableSolution: string; }
export interface JavaParameter { readonly type: string; readonly name: string; }
export interface JavaMethodModel {
  readonly name: string; readonly returnType: string; readonly parameters: readonly JavaParameter[]; readonly body: string;
  readonly visibility?: 'public' | 'protected' | 'private' | 'package'; readonly static?: boolean;
}
export interface JavaClassModel { readonly className: string; readonly classType: 'CLASS'; readonly packageName: string; readonly methods: readonly JavaMethodModel[]; }
export interface UnitTestModel {
  readonly required: true; readonly framework: 'JUNIT5'; readonly testClassName: string;
  readonly testMethods: readonly { readonly name: string; readonly body: string }[];
}
export interface ImplementationPlanRequest {
  readonly binding?: ImplementationBinding;
  /** Raw candidate artifacts already validated by a bound, narrow implementation profile. */
  readonly sourceArtifacts?: { readonly main: string; readonly test: string };
  readonly solution: AcceptedFullSolution; readonly originalPrompt: string; readonly constraints: readonly string[];
  readonly workspaceRoot: string; readonly workspaceTrusted: boolean; readonly language: 'JAVA'; readonly languageVersion: string;
  readonly buildTool: 'MAVEN'; readonly packageName: string; readonly className: string; readonly classType: 'CLASS';
  readonly requestedFiles: { readonly main: string; readonly test: string };
  readonly dependencies: readonly { readonly groupId: string; readonly artifactId: string }[];
  readonly unitTests: UnitTestModel; readonly acceptanceCriteria: readonly string[]; readonly classModel: JavaClassModel;
  readonly signal?: AbortSignal;
}
export interface ImplementationBinding {
  readonly profile: 'CLAMP_JAVA_MAVEN_V1';
  readonly requestId: string;
  readonly workspaceKey: string;
  readonly promptSha256: string;
  readonly pomSha256: string;
  readonly candidate: { readonly id: string; readonly origin: 'MEMORY' | 'INTERACTION'; readonly sha256: string };
  readonly requirements: readonly { readonly id: string; readonly sourceId: string; readonly start: number; readonly end: number; readonly sha256: string; readonly targets: readonly string[] }[];
  readonly evidence: readonly { readonly id: string; readonly start: number; readonly end: number; readonly sha256: string; readonly file: string; readonly requirements: readonly string[] }[];
  readonly modelSha256: string;
  readonly artifactSha256: readonly string[];
}
export interface WorkspaceInspection {
  readonly pomXml?: string; readonly existingFiles: ReadonlySet<string>; readonly conventionalDirectories: ReadonlySet<string>;
}
export interface WorkspaceInspector { inspect(workspaceRoot: string): Promise<WorkspaceInspection>; }
export interface PlannedFile { readonly relativePath: string; readonly absolutePath: string; readonly content: string; readonly action: 'CREATE'; }
export interface ImplementationPlanDetails {
  readonly language: 'JAVA';
  readonly languageVersion: string;
  readonly buildTool: 'MAVEN';
  readonly packageName: string;
  readonly className: string;
  readonly requestedFiles: { readonly main: string; readonly test: string };
  readonly dependencies: readonly { readonly groupId: string; readonly artifactId: string }[];
  readonly constraints: readonly string[];
  readonly acceptanceCriteria: readonly string[];
  readonly testClassName: string;
  readonly testMethods: readonly string[];
}
export interface ImplementationPlanSnapshot {
  readonly pomSha256: string;
  readonly existingFiles: readonly string[];
  readonly conventionalDirectories: readonly string[];
  readonly planSha256: string;
}
export interface ImplementationPlan {
  readonly binding?: ImplementationBinding;
  readonly eligibility: ImplementationEligibility; readonly reasonCodes: readonly string[]; readonly workspaceRoot: string;
  readonly files: readonly PlannedFile[]; readonly preview: string; readonly copilotCalls: 0; readonly commandsExecuted: 0;
  readonly details?: ImplementationPlanDetails;
  readonly snapshot?: ImplementationPlanSnapshot;
}

const JAVA_IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const JAVA_VERSION = /^(?:[1-9][0-9]*)(?:\.[0-9]+)?$/;
const PACKAGE_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*$/;

/** Builds a safe, deterministic preview. It deliberately has no write or process API. */
export class LocalImplementationPlanner {
  public constructor(private readonly inspector: WorkspaceInspector) {}

  public async plan(request: ImplementationPlanRequest): Promise<ImplementationPlan> {
    const base = { workspaceRoot: request.workspaceRoot, files: [], copilotCalls: 0 as const, commandsExecuted: 0 as const, details: detailsFor(request) };
    const reasons: string[] = [];
    if (request.signal?.aborted) return result(base, 'NOT_APPLICABLE', ['CANCELLED']);
    if (!request.workspaceTrusted) return result(base, 'NOT_APPLICABLE', ['WORKSPACE_NOT_TRUSTED']);
    if (request.solution.matchType !== 'FULL' || !request.solution.accepted) return result(base, 'NOT_APPLICABLE', ['FULL_SOLUTION_NOT_ACCEPTED']);
    if (request.solution.reusableSolution.trim() === '') reasons.push('SOLUTION_CONTENT_MISSING');
    if (request.originalPrompt.trim() === '') reasons.push('ORIGINAL_PROMPT_MISSING');
    if (request.constraints.length === 0) reasons.push('CONSTRAINTS_MISSING');
    if (request.acceptanceCriteria.length === 0) reasons.push('ACCEPTANCE_CRITERIA_MISSING');
    if (request.language !== 'JAVA' || request.buildTool !== 'MAVEN') return result(base, 'NOT_APPLICABLE', ['UNSUPPORTED_LANGUAGE_OR_BUILD_TOOL']);
    if (!JAVA_VERSION.test(request.languageVersion)) reasons.push('INVALID_LANGUAGE_VERSION');
    if (!validIdentifier(request.className) || !validIdentifier(request.classModel.className) || request.className !== request.classModel.className) reasons.push('INVALID_CLASS_NAME');
    if (request.classType !== 'CLASS' || request.classModel.classType !== 'CLASS') reasons.push('UNSUPPORTED_CLASS_TYPE');
    if (!PACKAGE_NAME.test(request.packageName) || request.packageName !== request.classModel.packageName) reasons.push('INVALID_PACKAGE_NAME');
    if (request.unitTests.required !== true || request.unitTests.framework !== 'JUNIT5' || !validIdentifier(request.unitTests.testClassName)) reasons.push('INVALID_UNIT_TEST_SPECIFICATION');
    if (request.unitTests.testMethods.length === 0) reasons.push('TEST_METHODS_MISSING');
    if (request.classModel.methods.length === 0) reasons.push('CLASS_MEMBERS_MISSING');
    for (const method of request.classModel.methods) {
      if (!validIdentifier(method.name) || method.returnType.trim() === '' || method.body.trim() === '') reasons.push('INCOMPLETE_METHOD_MODEL');
      if (method.parameters.some((parameter) => !JAVA_IDENTIFIER.test(parameter.name) || parameter.type.trim() === '')) reasons.push('INVALID_METHOD_PARAMETER');
    }
    if (reasons.length > 0) return result(base, 'NEEDS_ADAPTATION', unique(reasons));
    if (!path.isAbsolute(request.workspaceRoot) || path.basename(request.workspaceRoot) === '') return result(base, 'NOT_APPLICABLE', ['INVALID_WORKSPACE_ROOT']);

    const inspection = await this.inspector.inspect(request.workspaceRoot);
    if (request.signal?.aborted) return result(base, 'NOT_APPLICABLE', ['CANCELLED']);
    if (inspection.pomXml === undefined) return result(base, 'NOT_APPLICABLE', ['POM_XML_NOT_FOUND']);
    if (!inspection.conventionalDirectories.has('src/main/java') || !inspection.conventionalDirectories.has('src/test/java')) return result(base, 'NOT_APPLICABLE', ['NON_CONVENTIONAL_MAVEN_STRUCTURE']);
    const projectPom = request.binding ? inspection.pomXml
      .replace(/<!--[\s\S]*?-->/gu, '')
      .replace(/<(dependencyManagement|build|profiles)\b[^>]*>[\s\S]*?<\/\1>/gu, '') : inspection.pomXml;
    if (!pomDeclaresJavaVersion(projectPom, request.languageVersion)) reasons.push('JAVA_VERSION_NOT_CONFIRMED_IN_POM');
    for (const dependency of request.dependencies) if (!pomContainsDependency(projectPom, dependency.groupId, dependency.artifactId)) reasons.push(`DEPENDENCY_NOT_PRESENT:${dependency.groupId}:${dependency.artifactId}`);
    const mainPath = safeJavaPath(request.requestedFiles.main, 'src/main/java', request.packageName, request.className);
    const testPath = safeJavaPath(request.requestedFiles.test, 'src/test/java', request.packageName, request.unitTests.testClassName);
    if (mainPath === undefined || testPath === undefined) return result(base, 'NOT_APPLICABLE', ['INVALID_REQUESTED_PATH']);
    if (inspection.existingFiles.has(mainPath) || inspection.existingFiles.has(testPath)) reasons.push('FILE_CONFLICT');
    if (reasons.length > 0) return result(base, 'NEEDS_ADAPTATION', unique(reasons));
    const files = [plannedFile(mainPath, request.workspaceRoot, request.sourceArtifacts?.main ?? renderClass(request.classModel)), plannedFile(testPath, request.workspaceRoot, request.sourceArtifacts?.test ?? renderTest(request.unitTests, request.packageName))];
    const binding = request.binding;
    if (binding && (
      implementationDigest(request.originalPrompt) !== binding.promptSha256
      || implementationDigest(inspection.pomXml) !== binding.pomSha256
      || implementationDigest(request.solution.reusableSolution) !== binding.candidate.sha256
      || implementationDigest(JSON.stringify({ classModel: request.classModel, unitTests: request.unitTests })) !== binding.modelSha256
      || request.sourceArtifacts === undefined
      || implementationDigest(request.sourceArtifacts.main) !== binding.artifactSha256[0]
      || implementationDigest(request.sourceArtifacts.test) !== binding.artifactSha256[1]
      || files.some((file, index) => implementationDigest(file.content) !== binding.artifactSha256[index])
      || binding.requirements.some(item => implementationDigest(request.originalPrompt.slice(item.start, item.end)) !== item.sha256
        || (!['files', 'version'].includes(item.id) && !binding.evidence.some(proof => proof.requirements.includes(item.id))))
      || binding.evidence.some(item => implementationDigest(request.solution.reusableSolution.slice(item.start, item.end)) !== item.sha256
        || !files.some(file => file.relativePath === item.file))
    )) return result(base, 'NEEDS_ADAPTATION', ['CLAMP_BINDING_INVALID']);
    const snapshot = { pomSha256: implementationDigest(inspection.pomXml), existingFiles: [...inspection.existingFiles].sort(), conventionalDirectories: [...inspection.conventionalDirectories].sort(), planSha256: '' };
    const ready = result({ ...base, files, snapshot, binding }, 'READY_TO_APPLY', ['DETERMINISTIC_JAVA_MAVEN_PLAN']);
    return { ...ready, snapshot: { ...snapshot, planSha256: planFingerprint(ready) } };
  }
}

function result(base: Pick<ImplementationPlan, 'workspaceRoot' | 'files' | 'copilotCalls' | 'commandsExecuted' | 'details' | 'snapshot' | 'binding'>, eligibility: ImplementationEligibility, reasonCodes: readonly string[]): ImplementationPlan {
  const details = base.details;
  const metadata = details === undefined ? '' : [
    `Workspace: ${base.workspaceRoot}`,
    `Linguagem: ${details.language} ${details.languageVersion}`,
    `Build: ${details.buildTool}`,
    `Pacote: ${details.packageName}`,
    `Classe: ${details.className}`,
    `Arquivo de produção: ${details.requestedFiles.main}`,
    `Arquivo de testes: ${details.requestedFiles.test}`,
    `Testes: ${details.testClassName} (${details.testMethods.join(', ')})`,
    `Dependências verificadas: ${details.dependencies.map((dependency) => `${dependency.groupId}:${dependency.artifactId}`).join(', ') || 'nenhuma'}`,
    `Critérios de aceitação: ${details.acceptanceCriteria.join(' | ') || 'nenhum'}`,
    `Restrições: ${details.constraints.join(' | ') || 'nenhuma'}`,
    ...(base.binding ? [
      `Perfil validado: ${base.binding.profile}`,
      ...base.binding.requirements.map(item => `${item.id} (${item.start}–${item.end}) → ${item.targets.join(', ')}`),
    ] : []),
    `Estado da prévia: ${eligibility}`,
    'Observação: nenhuma alteração foi aplicada; esta é somente uma prévia local.',
  ].join('\n');
  const content = base.files.length === 0 ? 'Nenhuma alteração proposta.' : base.files.map((file) => `CREATE ${file.relativePath}\n${file.content}`).join('\n\n');
  const preview = [metadata, content].filter((section) => section !== '').join('\n\n');
  return { ...base, eligibility, reasonCodes, preview };
}
export function implementationDigest(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}
export function planFingerprint(plan: ImplementationPlan): string {
  return implementationDigest(JSON.stringify({
    schema: 'LOCAL_IMPLEMENTATION_PLAN_V2', workspaceRoot: plan.workspaceRoot, eligibility: plan.eligibility, details: plan.details,
    binding: plan.binding, preview: plan.preview, files: plan.files,
    pom: plan.snapshot?.pomSha256, existingFiles: plan.snapshot?.existingFiles, directories: plan.snapshot?.conventionalDirectories,
  }));
}
function detailsFor(request: ImplementationPlanRequest): ImplementationPlanDetails {
  return {
    language: request.language,
    languageVersion: request.languageVersion,
    buildTool: request.buildTool,
    packageName: request.packageName,
    className: request.className,
    requestedFiles: request.requestedFiles,
    dependencies: request.dependencies,
    constraints: request.constraints,
    acceptanceCriteria: request.acceptanceCriteria,
    testClassName: request.unitTests.testClassName,
    testMethods: request.unitTests.testMethods.map((method) => method.name),
  };
}
function plannedFile(relativePath: string, workspaceRoot: string, content: string): PlannedFile { return { relativePath, absolutePath: path.resolve(workspaceRoot, relativePath), content, action: 'CREATE' }; }
function validIdentifier(value: string): boolean { return JAVA_IDENTIFIER.test(value); }
function unique(values: readonly string[]): string[] { return [...new Set(values)]; }
function safeJavaPath(value: string, root: string, packageName: string, className: string): string | undefined {
  const normalized = value.replaceAll('\\', '/'); const expected = `${root}/${packageName.replaceAll('.', '/')}/${className}.java`;
  return normalized === expected && !normalized.includes('..') && !normalized.startsWith('/') ? normalized : undefined;
}
function pomContainsDependency(pom: string, groupId: string, artifactId: string): boolean {
  return [...pom.matchAll(/<dependency\b[^>]*>([\s\S]*?)<\/dependency>/g)].some((match) => { const body = match[1] ?? ''; return tagValue(body, 'groupId') === groupId && tagValue(body, 'artifactId') === artifactId; });
}
function pomDeclaresJavaVersion(pom: string, version: string): boolean { return ['java.version', 'maven.compiler.release', 'maven.compiler.source'].some((tag) => tagValue(pom, tag) === version); }
function tagValue(xml: string, tag: string): string | undefined { return xml.match(new RegExp(`<${escapeRegExp(tag)}>\\s*([^<]+?)\\s*</${escapeRegExp(tag)}>`, 'i'))?.[1]?.trim(); }
function escapeRegExp(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
export function renderClass(model: JavaClassModel): string {
  const methods = model.methods.map((method) => { const visibility = method.visibility === 'package' || method.visibility === undefined ? '' : `${method.visibility} `; const staticModifier = method.static === true ? 'static ' : ''; const parameters = method.parameters.map((parameter) => `${parameter.type} ${parameter.name}`).join(', '); return `    ${visibility}${staticModifier}${method.returnType} ${method.name}(${parameters}) {\n${indent(method.body, 8)}\n    }`; }).join('\n\n');
  return `package ${model.packageName};\n\npublic class ${model.className} {\n${methods}\n}\n`;
}
export function renderTest(model: UnitTestModel, packageName: string): string {
  const methods = model.testMethods.map((method) => `    @Test\n    void ${method.name}() {\n${indent(method.body, 8)}\n    }`).join('\n\n');
  return `package ${packageName};\n\nimport org.junit.jupiter.api.Test;\n\nimport static org.junit.jupiter.api.Assertions.*;\n\nclass ${model.testClassName} {\n${methods}\n}\n`;
}
function indent(value: string, spaces: number): string { const prefix = ' '.repeat(spaces); return value.split('\n').map((line) => `${prefix}${line}`).join('\n'); }
