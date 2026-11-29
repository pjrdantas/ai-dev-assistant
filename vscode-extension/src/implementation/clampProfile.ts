import type { ChatRequest } from '../presentation/chatSession.js';
import { decomposeChatRequirements } from '../knowledge/requirementDecomposition.js';
import { implementationDigest } from './localImplementationPlanner.js';
import type { ImplementationBinding, ImplementationPlanRequest } from './localImplementationPlanner.js';

const profile = 'CLAMP_JAVA_MAVEN_V1';
const packageName = 'com.example.pricing';
const classModel = {
  className: 'Clamp', classType: 'CLASS', packageName,
  methods: [{
    name: 'clamp', returnType: 'int', visibility: 'public', static: true,
    parameters: [{ type: 'int', name: 'valor' }, { type: 'int', name: 'minimo' }, { type: 'int', name: 'maximo' }],
    body: 'if (minimo >= maximo) throw new IllegalArgumentException();\nreturn Math.max(minimo, Math.min(valor, maximo - 1));',
  }],
} as const;
const main = 'src/main/java/com/example/pricing/Clamp.java';
const test = 'src/test/java/com/example/pricing/ClampTest.java';

export function clampJavaVersion(pom: string): string | undefined {
  const visible = pom.replace(/<!--[\s\S]*?-->/gu, '');
  const versions = new Set([...visible.matchAll(/<(maven\.compiler\.(?:release|source|target)|java\.version)>\s*([^<]+?)\s*<\/\1>/gu)]
    .map(match => match[2]?.trim()));
  const version = [...versions][0];
  return versions.size === 1 && version && /^[1-9]\d*$/u.test(version) && Number(version) >= 8 ? version : undefined;
}

// Complete clauses of the pilot contract. Recognition consumes each entire clause.
const clauses = [
  { id: 'class', text: /^(?:implemente|implement) (?:a classe|the class) Clamp (?:no pacote|in package) com\.example\.pricing (?:com|using) Maven$/iu, targets: ['Clamp', 'POM_MAVEN_LAYOUT'] },
  { id: 'signature', text: /^(?:use|utilize) (?:a assinatura|the signature) public static int clamp\(int valor, int minimo, int maximo\)$/iu, targets: ['Clamp.clamp'] },
  { id: 'range', text: /^(?:use limite inferior inclusivo e limite superior exclusivo|use an inclusive lower bound and an exclusive upper bound)$/iu, targets: ['Clamp.clamp', 'ClampTest'] },
  { id: 'behavior', text: /^(?:retorne o mínimo abaixo do intervalo, preserve o valor dentro do intervalo e retorne o máximo menos um acima ou no limite superior|return the minimum below the range, preserve the value within the range, and return the maximum minus one at or above the upper bound)$/iu, targets: ['Clamp.clamp', 'ClampTest'] },
  { id: 'invalid', text: /^(?:lance IllegalArgumentException quando o mínimo for maior ou igual ao máximo|throw IllegalArgumentException when the minimum is greater than or equal to the maximum)$/iu, targets: ['Clamp.clamp', 'ClampTest'] },
  { id: 'tests', text: /^(?:crie ClampTest com testes JUnit 5 para as regras acima|create ClampTest with JUnit 5 tests for the rules above)$/iu, targets: ['POM_JUNIT5', 'ClampTest'] },
  { id: 'files', text: /^(?:crie somente arquivos novos, preserve o pom\.xml e não altere arquivos durante a prévia|only create new files, preserve pom\.xml, and do not change files during preview)$/iu, targets: ['CREATE', 'READ_ONLY_PREVIEW'] },
  { id: 'version', text: /^(?:use|utilize) Java ([1-9]\d*(?:\.\d+)?)$/iu, targets: ['POM_JAVA_VERSION'] },
] as const;

export function verifyClampProfile(
  request: ChatRequest, workspaceRoot: string, pom: string,
): ImplementationPlanRequest | { readonly rejection: string } {
  const languageVersion = clampJavaVersion(pom);
  if (!languageVersion) return { rejection: 'CLAMP_JAVA_VERSION_UNPROVEN' };
  const requirements: Array<ImplementationBinding['requirements'][number]> = [];
  const seen = new Set<string>();
  const decomposed = decomposeChatRequirements(request.prompt);
  // Newlines are the only clause boundaries in V1, including inside a decomposition block.
  for (const match of request.prompt.matchAll(/[^\r\n]+/gu)) {
    const raw = match[0];
    if (!raw.trim()) continue;
    const start = match.index;
    const parent = decomposed.find(item => item.sourceSpan && item.sourceSpan.start <= start + raw.length - raw.trimStart().length
      && item.sourceSpan.end >= start + raw.trimEnd().length);
    const text = raw.trim().replace(/^(?:\d+[.)]|[-*])\s+/u, '').replace(/\.$/u, '').replace(/[ \t]+/gu, ' ');
    const clause = clauses.find(item => item.text.test(text));
    const javaNames: readonly string[] = text.match(/\b(?:clamp(?:test)?|illegalargumentexception|com\.example\.pricing)\b/giu) ?? [];
    if (!clause || !parent || parent.dependencies?.length || seen.has(clause.id)
      || javaNames.some(name => !['Clamp', 'ClampTest', 'clamp', 'IllegalArgumentException', packageName].includes(name))
      || (clause.id === 'signature' && !text.endsWith('public static int clamp(int valor, int minimo, int maximo)'))
      || (clause.id === 'class' && !javaNames.includes('Clamp'))
      || (clause.id === 'tests' && (!javaNames.includes('ClampTest') || !['range', 'behavior', 'invalid'].every(id => seen.has(id))))
      || (clause.id === 'invalid' && !javaNames.includes('IllegalArgumentException'))) return { rejection: `CLAMP_UNSUPPORTED_REQUIREMENT:${parent?.id ?? start}` };
    if (clause.id === 'version' && clause.text.exec(text)?.[1] !== languageVersion) return { rejection: 'CLAMP_JAVA_VERSION_MISMATCH' };
    seen.add(clause.id);
    requirements.push({ id: clause.id, sourceId: parent.id, start, end: start + raw.length, sha256: implementationDigest(raw), targets: [...clause.targets] });
  }
  const missing = clauses.find(item => item.id !== 'version' && !seen.has(item.id));
  if (missing) return { rejection: `CLAMP_MISSING_REQUIREMENT:${missing.id}` };

  const result = request.result;
  const solution = result?.reusableSolution;
  if (result?.matchType !== 'FULL' || !result.contextCompatible || !result.origin || !result.memoryId || !solution) {
    return { rejection: 'CLAMP_CANDIDATE_IDENTITY_UNAVAILABLE' };
  }
  const parsed = parseRecoveredArtifacts(solution);
  if (!parsed) return { rejection: 'CLAMP_SOLUTION_ARTIFACTS_UNPROVEN' };
  const artifacts = { main: parsed.main.source, test: parsed.test.source };
  const unitTests = {
    required: true as const, framework: 'JUNIT5' as const, testClassName: 'ClampTest',
    testMethods: parsed.testMethods.map(name => ({ name, body: '' })),
  };
  const evidence = [
    { id: 'class-source', start: parsed.main.start, end: parsed.main.end, sha256: implementationDigest(parsed.main.fence), file: main,
      requirements: requirements.filter(item => ['class', 'signature', 'range', 'behavior', 'invalid'].includes(item.id)).map(item => item.id) },
    { id: 'test-source', start: parsed.test.start, end: parsed.test.end, sha256: implementationDigest(parsed.test.fence), file: test,
      requirements: requirements.filter(item => ['range', 'behavior', 'invalid', 'tests'].includes(item.id)).map(item => item.id) },
  ];
  const binding: ImplementationBinding = {
    profile, requestId: request.id, workspaceKey: request.workspaceKey, promptSha256: implementationDigest(request.prompt),
    pomSha256: implementationDigest(pom),
    candidate: { id: result.memoryId, origin: result.origin, sha256: implementationDigest(solution) },
    requirements, evidence,
    modelSha256: implementationDigest(JSON.stringify({ classModel, unitTests })),
    artifactSha256: [implementationDigest(artifacts.main), implementationDigest(artifacts.test)],
  };
  return {
    solution: { matchType: 'FULL', accepted: true, reusableSolution: solution }, originalPrompt: request.prompt,
    constraints: ['Arquivos novos somente', 'Preservar pom.xml', 'Prévia somente leitura'],
    workspaceRoot, workspaceTrusted: true, language: 'JAVA', languageVersion, buildTool: 'MAVEN',
    packageName, className: classModel.className, classType: classModel.classType, classModel, unitTests, sourceArtifacts: artifacts,
    requestedFiles: { main, test }, dependencies: [{ groupId: 'org.junit.jupiter', artifactId: 'junit-jupiter' }],
    acceptanceCriteria: ['Limite inferior inclusivo, superior exclusivo', 'Limites iguais ou invertidos rejeitados', 'Sete testes JUnit 5'],
    binding,
  };
}

interface RecoveredUnit { readonly source: string; readonly fence: string; readonly start: number; readonly end: number; }
interface ParsedArtifacts { readonly main: RecoveredUnit; readonly test: RecoveredUnit; readonly testMethods: readonly string[]; }

function parseRecoveredArtifacts(solution: string): ParsedArtifacts | undefined {
  const blocks = [...solution.matchAll(/```([^\r\n`]*)\r?\n([\s\S]*?)\r?\n```/gu)];
  if (blocks.length !== 2 || blocks.some(block => block[1]?.trim().toLocaleLowerCase('en-US') !== 'java')) return undefined;
  const units = blocks.map(block => {
    const fence = block[0]; const source = block[2]; const offset = block.index ?? -1;
    if (source === undefined || offset < 0) return undefined;
    return { source, fence, start: offset, end: offset + fence.length };
  });
  if (units.some(unit => unit === undefined)) return undefined;
  const recovered = units as RecoveredUnit[];
  const main = recovered.find(unit => validMainUnit(unit.source));
  const test = recovered.find(unit => validTestUnit(unit.source) !== undefined);
  if (!main || !test || main === test) return undefined;
  const testMethods = validTestUnit(test.source);
  return testMethods ? { main, test, testMethods } : undefined;
}

function validMainUnit(source: string): boolean {
  const alternatives = [
    `package ${packageName}; public class Clamp { public static int clamp(int valor, int minimo, int maximo) { if (minimo >= maximo) throw new IllegalArgumentException(); return Math.max(minimo, Math.min(valor, maximo - 1)); } }`,
    `package ${packageName}; public class Clamp { public static int clamp(int valor, int minimo, int maximo) { if (minimo >= maximo) throw new IllegalArgumentException(); if (valor < minimo) return minimo; if (valor >= maximo) return maximo - 1; return valor; } }`,
  ];
  const actual = javaTokens(source);
  return alternatives.some(candidate => sameTokens(actual, javaTokens(candidate)));
}

function validTestUnit(source: string): readonly string[] | undefined {
  const tokens = javaTokens(source);
  const prefixes = [
    `package ${packageName}; import org.junit.jupiter.api.Test; import static org.junit.jupiter.api.Assertions.*; class ClampTest {`,
    `package ${packageName}; import static org.junit.jupiter.api.Assertions.assertEquals; import static org.junit.jupiter.api.Assertions.assertThrows; import org.junit.jupiter.api.Test; class ClampTest {`,
    `package ${packageName}; import static org.junit.jupiter.api.Assertions.assertThrows; import static org.junit.jupiter.api.Assertions.assertEquals; import org.junit.jupiter.api.Test; class ClampTest {`,
  ].map(javaTokens);
  const prefix = prefixes.find(candidate => startsWithTokens(tokens, candidate));
  if (prefix === undefined) return undefined;
  let index = prefix.length;
  const names = new Set<string>();
  const covered = new Set<string>();
  while (tokens[index] !== '}') {
    if (tokens[index] !== '@' || tokens[index + 1] !== 'Test' || tokens[index + 2] !== 'void') return undefined;
    const name = tokens[index + 3];
    if (!name || !/^[A-Za-z_$][A-Za-z0-9_$]*$/u.test(name) || names.has(name)
      || tokens[index + 4] !== '(' || tokens[index + 5] !== ')' || tokens[index + 6] !== '{') return undefined;
    names.add(name);
    index += 7;
    const call = parseAssertion(tokens, index);
    if (!call || covered.has(call.case)) return undefined;
    covered.add(call.case);
    index = call.end;
    if (tokens[index] !== ';' || tokens[index + 1] !== '}') return undefined;
    index += 2;
  }
  if (index !== tokens.length - 1 || names.size !== 7
    || !['below', 'lower', 'inside', 'upper', 'above', 'equal-invalid', 'inverted-invalid'].every(item => covered.has(item))) return undefined;
  return [...names];
}

function parseAssertion(tokens: readonly string[], start: number): { readonly case: string; readonly end: number } | undefined {
  if (tokens[start] === 'assertEquals') {
    const parsed = callArguments(tokens, start + 1);
    if (!parsed || parsed.args.length !== 2) return undefined;
    const expected = integerLiteral(parsed.args[0]!);
    const invocation = parsed.args[1]!;
    if (expected === undefined || !sameTokens(invocation.slice(0, 3), ['Clamp', '.', 'clamp']) || invocation[3] !== '(') return undefined;
    const args = callArguments(invocation, 3);
    if (!args || args.end !== invocation.length || args.args.length !== 3) return undefined;
    const [value, minimum, maximum] = args.args.map(integerLiteral);
    if (value === undefined || minimum === undefined || maximum === undefined || minimum >= maximum) return undefined;
    const actual = Math.max(minimum, Math.min(value, maximum - 1));
    if (actual !== expected) return undefined;
    const category = value < minimum ? 'below' : value === minimum ? 'lower' : value < maximum ? 'inside' : value === maximum ? 'upper' : 'above';
    return { case: category, end: parsed.end };
  }
  if (tokens[start] === 'assertThrows') {
    const parsed = callArguments(tokens, start + 1);
    if (!parsed || parsed.args.length !== 2 || !sameTokens(parsed.args[0]!, ['IllegalArgumentException', '.', 'class'])) return undefined;
    const expression = parsed.args[1]!;
    if (!sameTokens(expression.slice(0, 5), ['(', ')', '->', 'Clamp', '.']) || expression[5] !== 'clamp' || expression[6] !== '(') return undefined;
    const args = callArguments(expression, 6);
    if (!args || args.end !== expression.length || args.args.length !== 3) return undefined;
    const values = args.args.map(integerLiteral);
    if (values.some(value => value === undefined)) return undefined;
    const minimum = values[1]!; const maximum = values[2]!;
    if (minimum === maximum) return { case: 'equal-invalid', end: parsed.end };
    if (minimum > maximum) return { case: 'inverted-invalid', end: parsed.end };
  }
  return undefined;
}

function callArguments(tokens: readonly string[], openIndex: number): { readonly args: readonly (readonly string[])[]; readonly end: number } | undefined {
  if (tokens[openIndex] !== '(') return undefined;
  const args: string[][] = [[]];
  let depth = 0;
  for (let index = openIndex + 1; index < tokens.length; index++) {
    const token = tokens[index]!;
    if (token === '(') { depth++; args.at(-1)!.push(token); continue; }
    if (token === ')') {
      if (depth === 0) return { args: args.length === 1 && args[0]!.length === 0 ? [] : args, end: index + 1 };
      depth--; args.at(-1)!.push(token); continue;
    }
    if (token === ',' && depth === 0) { args.push([]); continue; }
    args.at(-1)!.push(token);
  }
  return undefined;
}

function integerLiteral(tokens: readonly string[]): number | undefined {
  const text = tokens.length === 1 ? tokens[0] : tokens.length === 2 && tokens[0] === '-' ? `-${tokens[1]}` : undefined;
  if (text === undefined || !/^-?\d+$/u.test(text)) return undefined;
  const value = Number(text);
  return Number.isSafeInteger(value) ? value : undefined;
}

function javaTokens(source: string): string[] {
  const tokens = source.match(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[A-Za-z_$][A-Za-z0-9_$]*|\d+|(?:>=|<=|==|!=|&&|\|\||->|\+\+|--|::)|[^\s]/gu) ?? [];
  return tokens.filter(token => !token.startsWith('//') && !token.startsWith('/*'));
}
function sameTokens(left: readonly string[], right: readonly string[]): boolean { return left.length === right.length && left.every((token, index) => token === right[index]); }
function startsWithTokens(tokens: readonly string[], prefix: readonly string[]): boolean { return prefix.every((token, index) => tokens[index] === token); }
