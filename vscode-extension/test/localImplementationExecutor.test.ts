import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';

import { LocalImplementationExecutor, sameWorkspacePath, type WorkspaceEditGateway, type WorkspaceEditLike } from '../src/implementation/localImplementationExecutor.js';
import type { ImplementationPlan, WorkspaceInspector } from '../src/implementation/localImplementationPlanner.js';
import { LocalImplementationPlanner } from '../src/implementation/localImplementationPlanner.js';
import { workspaceKey } from '../src/interactions/interactionCapture.js';
import { mavenFixture } from './fixtures/mavenProjectFixture.js';

const ROOT = path.resolve(path.sep, 'isolated', 'authorized-workspace');
async function ready(): Promise<ImplementationPlan> {
  return new LocalImplementationPlanner({ async inspect() { return mavenFixture(); } }).plan({
    solution: { matchType: 'FULL', accepted: true, reusableSolution: 'Clamp FULL' }, originalPrompt: 'Crie Clamp.', constraints: ['Não alterar pom.xml'], workspaceRoot: ROOT, workspaceTrusted: true, language: 'JAVA', languageVersion: '21', buildTool: 'MAVEN', packageName: 'com.example.pricing', className: 'Clamp', classType: 'CLASS', requestedFiles: { main: 'src/main/java/com/example/pricing/Clamp.java', test: 'src/test/java/com/example/pricing/ClampTest.java' }, dependencies: [{ groupId: 'org.junit.jupiter', artifactId: 'junit-jupiter' }], unitTests: { required: true, framework: 'JUNIT5', testClassName: 'ClampTest', testMethods: [{ name: 'works', body: 'assertEquals(1, 1);' }] }, acceptanceCriteria: ['compila'], classModel: { className: 'Clamp', classType: 'CLASS', packageName: 'com.example.pricing', methods: [{ name: 'clamp', returnType: 'int', parameters: [], body: 'return 1;', visibility: 'public', static: true }] },
  });
}

function gateway(results: boolean[] = [true, true]): { gateway: WorkspaceEditGateway; created: string[] } {
  const created: string[] = []; let index = 0;
  const gateway: WorkspaceEditGateway = { create(): WorkspaceEditLike { return { createFile(uri) { created.push(uri); } }; }, async apply() { return results[index++] ?? false; } };
  return { gateway, created };
}
function executor(plan: ImplementationPlan, inspection: ReturnType<typeof mavenFixture>, editGateway: WorkspaceEditGateway, extra: Partial<{ trusted: boolean; folders: string[]; currentRoot: string; pathReason: string }> = {}) {
  const inspector: WorkspaceInspector = { async inspect() { return inspection; } };
  return new LocalImplementationExecutor(inspector, { currentWorkspaceRoot: () => extra.currentRoot ?? ROOT, workspaceFolders: () => extra.folders ?? [ROOT], isTrusted: () => extra.trusted ?? true, edits: editGateway, pathSafety: { async validate() { return extra.pathReason; } } });
}

test('aplica exatamente dois arquivos novos via WorkspaceEdit e não executa comandos', async () => {
  const plan = await ready(); const applied = gateway();
  const result = await executor(plan, mavenFixture(), applied.gateway).apply(plan);
  assert.equal(result.status, 'APPLIED');
  assert.deepEqual(result.files.map((file) => file.status), ['CREATED', 'CREATED']);
  assert.equal(applied.created.length, 2);
});

test('reproduz planejamento e aplicação no mesmo workspace e aceita equivalentes Windows', async () => {
  const plan = await ready(); const applied = gateway();
  const sessionWorkspaceKey = workspaceKey(ROOT)!;
  assert.notEqual(sessionWorkspaceKey, plan.workspaceRoot);
  assert.notEqual(path.resolve(sessionWorkspaceKey), path.resolve(plan.workspaceRoot));
  const equivalentRoot = process.platform === 'win32' ? ROOT.replaceAll('\\', '/').toUpperCase() : ROOT;
  const result = await executor(plan, mavenFixture(), applied.gateway, { currentRoot: equivalentRoot, folders: [equivalentRoot] }).apply(plan);
  assert.equal(result.status, 'APPLIED');
  assert.equal(sameWorkspacePath('C:\\Authorized\\..\\Authorized\\Workspace', 'c:/authorized/workspace'), process.platform === 'win32');
  assert.equal(result.reasonCodes.length, 0);
});

test('mantém WORKSPACE_MISMATCH para workspace diferente', async () => {
  const plan = await ready(); const applied = gateway();
  const result = await executor(plan, mavenFixture(), applied.gateway, { currentRoot: 'C:\\isolated\\other-workspace' }).apply(plan);
  assert.equal(result.status, 'BLOCKED');
  assert.deepEqual(result.reasonCodes, ['WORKSPACE_MISMATCH']);
  assert.equal(applied.created.length, 0);
});

test('rejeita plano adulterado, workspace divergente, multi-root e não confiável antes da escrita', async () => {
  const plan = await ready(); const changed = { ...plan, files: plan.files.map((file) => ({ ...file, content: `${file.content}\n// adulterado` })) };
  const applied = gateway();
  assert.equal((await executor(changed, mavenFixture(), applied.gateway).apply(changed)).reasonCodes[0], 'PLAN_INTEGRITY_MISMATCH');
  assert.equal((await executor(plan, { ...mavenFixture(), pomXml: 'changed' }, applied.gateway).apply(plan)).reasonCodes[0], 'POM_CHANGED');
  assert.equal((await executor(plan, mavenFixture(), applied.gateway, { folders: [ROOT, 'C:\\other'] }).apply(plan)).reasonCodes[0], 'MULTI_ROOT_OR_WRONG_WORKSPACE');
  assert.equal((await executor(plan, mavenFixture(), applied.gateway, { trusted: false }).apply(plan)).reasonCodes[0], 'WORKSPACE_NOT_TRUSTED');
  assert.equal(applied.created.length, 0);
});

test('reporta falha parcial por arquivo e não tenta rollback destrutivo', async () => {
  const plan = await ready(); const applied = gateway([true, false]);
  const result = await executor(plan, mavenFixture(), applied.gateway).apply(plan);
  assert.equal(result.status, 'PARTIAL');
  assert.deepEqual(result.files.map((file) => file.status), ['CREATED', 'FAILED']);
});

test('bloqueia path safety, cancelamento e conflitos capturados após o planejamento', async () => {
  const plan = await ready(); const applied = gateway();
  assert.equal((await executor(plan, mavenFixture(), applied.gateway, { pathReason: 'SYMLINK_OR_JUNCTION' }).apply(plan)).reasonCodes[0], 'SYMLINK_OR_JUNCTION:src/main/java/com/example/pricing/Clamp.java');
  const controller = new AbortController(); controller.abort();
  assert.equal((await executor(plan, mavenFixture(), applied.gateway).apply(plan, controller.signal)).status, 'CANCELLED');
  assert.equal((await executor(plan, mavenFixture(['src/main/java/com/example/pricing/Clamp.java']), applied.gateway).apply(plan)).reasonCodes[0], 'WORKSPACE_FILES_CHANGED');
});

test('explica por arquivo quando a aplicação é bloqueada ou ignorada', async () => {
  const plan = await ready(); const applied = gateway();
  const blocked = await executor(plan, mavenFixture(), applied.gateway, { trusted: false }).apply(plan);
  assert.equal(blocked.status, 'BLOCKED');
  assert.deepEqual(blocked.files.map((file) => [file.status, file.reason]), [['BLOCKED', 'WORKSPACE_NOT_TRUSTED'], ['BLOCKED', 'WORKSPACE_NOT_TRUSTED']]);
  const skipped = await executor({ ...plan, eligibility: 'NEEDS_ADAPTATION', snapshot: undefined, files: [] }, mavenFixture(), applied.gateway).apply({ ...plan, eligibility: 'NEEDS_ADAPTATION', snapshot: undefined, files: [] });
  assert.equal(skipped.status, 'SKIPPED');
  assert.equal(skipped.files.length, 0);
});
