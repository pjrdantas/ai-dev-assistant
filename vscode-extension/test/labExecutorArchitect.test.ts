import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NliLaboratoryExecutor, verifyPhysicalPath, type PilotRunPlan } from '../src/experimental/nli/labExecutor.js';

test('ARCHITECT: laboratory runner verifies all paths and emits immutable canonical command', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ads13-r11-'));
  try {
    const allowed = join(root, 'allowed');
    mkdirSync(allowed);
    const model = join(allowed, 'model');
    mkdirSync(model);
    const workerDir = join(allowed, 'worker-dir');
    mkdirSync(workerDir);
    const worker = join(workerDir, 'worker.mjs');
    const evidence = join(allowed, 'evidence.txt');
    const requirement = join(allowed, 'requirement.txt');
    for (const file of [worker, evidence, requirement]) writeFileSync(file, 'synthetic-only');
    const aliasDir = join(allowed, 'alias-worker');
    symlinkSync(workerDir, aliasDir, 'junction');
    const alias = join(aliasDir, 'worker.mjs');
    const outsideDir = join(root, 'outside-dir');
    mkdirSync(outsideDir);
    const outside = join(outsideDir, 'outside.txt');
    writeFileSync(outside, 'synthetic-only');
    symlinkSync(outsideDir, join(allowed, 'escape'), 'junction');
    const plan: PilotRunPlan = { labId: 'LAB-1', allowedRoots: [allowed], modelDirectory: model, workerScript: alias, cwd: allowed, nodeExecutable: 'node', cases: [{ caseId: 'C-1', evidencePath: evidence, requirementPath: requirement, compatible: true }] };
    const ex = new NliLaboratoryExecutor({ maxMemoryBytes: 1024, initializationTimeoutMs: 100, inferenceTimeoutMs: 100 });
    const cmd = ex.prepare(plan);
    assert.equal(cmd.executable, realpathSync(process.execPath));
    assert.equal(cmd.args[0], realpathSync(worker));
    assert.equal(Object.isFrozen(cmd), true);
    assert.equal(Object.isFrozen(cmd.args), true);
    assert.throws(() => { (cmd.args as string[])[0] = 'untrusted-worker'; }, TypeError);
    assert.throws(() => verifyPhysicalPath(join(allowed, 'escape', 'outside.txt'), [allowed]), /PATH_OUTSIDE_PHYSICAL_ALLOWLIST/);
    assert.throws(() => ex.prepare({ ...plan, cases: [{ caseId: 'C-2', evidencePath: outside, requirementPath: requirement, compatible: true }] }), /PATH_OUTSIDE_PHYSICAL_ALLOWLIST/);
    assert.throws(() => ex.prepare({ ...plan, cases: [{ caseId: '', evidencePath: evidence, requirementPath: requirement, compatible: true }] }), /INVALID_PILOT_CASE/);
    assert.throws(() => ex.prepare({ ...plan, cases: [...plan.cases, ...plan.cases] }), /INVALID_PILOT_CASE/);
    assert.throws(() => ex.prepare({ ...plan, nodeExecutable: 'other-node' }), /PATH_NOT_ABSOLUTE|PATH_NOT_RESOLVED|UNTRUSTED_NODE_EXECUTABLE/);
    const dry = await ex.dryRun(plan, { spawn: async () => { throw new Error('NO_SPAWN_ALLOWED'); } });
    assert.equal(dry.status, 'DRY_RUN');
    assert.equal(dry.processSpawned, false);
    assert.equal(Object.isFrozen(dry.cases), true);
    let exited = false;
    const handle = { pid: 7, generation: 'g1', labId: 'LAB-1', owner: 'ADS-01', kill: () => undefined, waitForExit: async () => exited };
    ex.generationGate().beginHandle(handle);
    assert.equal(await ex.generationGate().confirmHandleExit(10), false);
    assert.equal(ex.generationGate().canStart(), false);
    exited = true;
    assert.equal(await ex.generationGate().confirmHandleExit(10), true);
    assert.equal(ex.generationGate().canStart(), true);
    const blocked = await ex.run(plan);
    assert.equal(blocked.status, 'BLOCKED');
    assert.equal(blocked.processSpawned, false);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test('ARCHITECT: even explicit constructor flag cannot launch real inference', async () => {
  const ex = new NliLaboratoryExecutor({ maxMemoryBytes: 1024, initializationTimeoutMs: 100, inferenceTimeoutMs: 100, realInferenceAuthorized: true });
  const root = mkdtempSync(join(tmpdir(), 'ads13-block-'));
  try {
    const model = join(root, 'model');
    mkdirSync(model);
    const file = join(root, 'data.txt');
    writeFileSync(file, 'synthetic-only');
    await assert.rejects(ex.run({ labId: 'LAB', allowedRoots: [root], modelDirectory: model, workerScript: file, cwd: root, nodeExecutable: 'node', cases: [{ caseId: 'C', evidencePath: file, requirementPath: file, compatible: true }] }), /REAL_INFERENCE_GATE_REQUIRES_HUMAN_REAUTHORIZATION/);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test('ARCHITECT: generation cannot be reopened through a public method or mutable state', async () => {
  const gate = new (await import('../src/experimental/nli/labExecutor.js')).PilotGenerationGate();
  let waitCalls = 0;
  let exited = false;
  const handle = {
    pid: 321, generation: 'g-exit', labId: 'LAB', owner: 'ADS-01',
    kill() {}, waitForExit: async () => { waitCalls++; return exited; }
  };
  gate.beginHandle(handle);
  assert.equal(gate.canStart(), false);
  const untrusted = gate as unknown as Record<string, unknown>;
  assert.equal(typeof untrusted.confirmExit, 'undefined');
  assert.equal(typeof untrusted.begin, 'undefined');
  untrusted.open = true;
  untrusted.pending = undefined;
  assert.equal(gate.canStart(), false);
  assert.throws(() => gate.beginHandle({ ...handle, pid: 322, generation: 'g-next' }), /PREVIOUS_GENERATION_NOT_CONFIRMED/);
  assert.equal(waitCalls, 0);
  assert.equal(await gate.confirmHandleExit(100), false);
  assert.equal(gate.canStart(), false);
  exited = true;
  assert.equal(await gate.confirmHandleExit(100), true);
  assert.equal(gate.canStart(), true);
  assert.ok(waitCalls >= 2);
  gate.beginHandle({ ...handle, pid: 322, generation: 'g-next' });
  assert.equal(gate.canStart(), false);
});
