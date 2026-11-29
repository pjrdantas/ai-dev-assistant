import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { appendExecutionEvidence, readExecutionEvidence, summarizeFixtureJournal, verifyOwnedPidAbsent, writeExecutionReport } from './ads014-execution-evidence.mjs';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const localRoot = join(repoRoot, '.ai-dev-assistant');

const originalJournal = join(localRoot, '25ccc0e1-f375-43cd-8f26-ea8a38817fd8-journal.ndjson');
test('the original 25CA journal still verifies the frozen batch accounting', { skip: !existsSync(originalJournal) }, () => {
  const path = originalJournal;
  assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'),
    'fc8429f9d47eb2a43d3c8a74a42a2e158f35c94f43f0e27418e16749e8d0fe92');
  const rows = readExecutionEvidence(path);
  const { finalJournal, journalSummary } = summarizeFixtureJournal(rows);
  assert.equal(rows.length, 64);
  assert.equal(finalJournal.length, 32);
  assert.deepEqual({ ...journalSummary }, { INFER_RESULT_RECEIVED: 28, PREINFERENCE_REJECTED: 4 });
  for (const row of finalJournal) {
    const expected = row.status === 'INFER_RESULT_RECEIVED' ? 1 : 0;
    assert.equal(row.inferRequests, expected);
    assert.equal(row.inferResultsReceived, expected);
  }
});

test('consolidation and output failures preserve incremental evidence', () => {
  const temp = mkdtempSync(join(repoRoot, '25cb-evidence-'));
  try {
    const journal = join(temp, 'evidence.ndjson');
    const report = join(temp, 'report.json');
    const context = { executionId: 'offline', taskId: 'ADS-014-R7' };
    const owner = { pid: 123, generation: 'g1', owner: 'test-owner' };
    const events = [
      { type: 'PROCESS_SPAWN', ...owner },
      { type: 'OWNERSHIP_REGISTERED', ...owner },
      { type: 'RSS_SAMPLE', bytes: 1024, ...owner },
      { type: 'INFERENCE_RESULT', probabilities: [0.8, 0.1, 0.1], inferenceMs: 12, ipcRoundTripMs: 14, ...owner },
      { type: 'EXIT_VERIFICATION', exitConfirmed: false, pidAbsentAfterExit: false, ...owner },
    ];
    for (const event of events) appendExecutionEvidence(journal, context, event);
    const before = readFileSync(journal);
    assert.throws(() => writeExecutionReport(report, () => { throw Error('SIMULATED_CONSOLIDATION_FAILURE'); }), /SIMULATED_CONSOLIDATION_FAILURE/);
    assert.throws(() => writeExecutionReport(temp, () => ({ events })));
    writeExecutionReport(report, () => ({ processSafetyPassed: false, telemetry: readExecutionEvidence(journal) }));
    assert.throws(() => writeExecutionReport(report, () => ({})), { code: 'EEXIST' });
    assert.deepEqual(readFileSync(journal), before);
    const parsed = JSON.parse(readFileSync(report, 'utf8'));
    assert.equal(parsed.processSafetyPassed, false);
    assert.deepEqual(parsed.telemetry.map(({ at, executionId, taskId, ...entry }) => entry), events);
  } finally {
    for (const name of ['evidence.ndjson', 'report.json']) rmSync(join(temp, name), { force: true });
    rmdirSync(temp);
  }
});

test('exit verification fails closed for missing exit event, live PID and denied probe', () => {
  const absent = () => { throw Object.assign(Error('absent'), { code: 'ESRCH' }); };
  const denied = () => { throw Object.assign(Error('denied'), { code: 'EPERM' }); };
  assert.equal(verifyOwnedPidAbsent(123, false, absent), false);
  assert.equal(verifyOwnedPidAbsent(123, true, () => true), false);
  assert.equal(verifyOwnedPidAbsent(123, true, denied), false);
  assert.equal(verifyOwnedPidAbsent(123, true, absent), true);
});
