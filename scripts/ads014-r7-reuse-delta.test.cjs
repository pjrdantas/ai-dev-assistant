'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const runnerPath = process.argv[2];
if (!runnerPath) throw Error('RUNNER_PATH_REQUIRED');
const source = fs.readFileSync(runnerPath, 'utf8');
const begin = source.indexOf('async function finalizePhase(');
const end = source.indexOf('\nconst physical =', begin);
assert(begin > 0 && end > begin);
const processRecord = { generation: 'g1', initializeRequests: 1, inferRequests: 0, inferResultsReceived: 0, failures: 0, inferRequestsByFixture: {}, inferResultsByFixture: {} };
const journal = [];
const context = {
  processes: [processRecord],
  activeFixtureId: undefined,
  LocalOnnxNliAdapter: class { async dispose() {} },
  config: () => ({}),
  supervisedFactory: () => { throw Error('NO_SPAWN_ALLOWED'); },
  gate: { async confirmHandleExit() { return true; } },
  performance,
  appendJournal: (entry) => journal.push(entry),
  makeInput: () => ({ input: {}, registry: {}, provenance: {} }),
  bridge: { async evaluateWithRealNliBridge() {
    const fixtureId = context.activeFixtureId;
    processRecord.inferRequests++;
    processRecord.inferRequestsByFixture[fixtureId] = (processRecord.inferRequestsByFixture[fixtureId] ?? 0) + 1;
    processRecord.inferResultsReceived++;
    processRecord.inferResultsByFixture[fixtureId] = (processRecord.inferResultsByFixture[fixtureId] ?? 0) + 1;
    return { snapshot: { assessments: [{ evidenceId: fixtureId, label: 'ENTAILMENT', status: 'CONFIRMED', reasonCodes: [] }] }, decision: { publicDecision: 'PARTIAL', executionAuthorization: 'NOT_GRANTED' } };
  } },
  Error,
};
vm.createContext(context);
vm.runInContext(source.slice(begin, end) + '\nthis.runPhase = runPhase;', context);
(async () => {
  const selected = [
    { id: 'FIXTURE-01', evidenceId: 'FIXTURE-01', language: 'en', family: 'EQUIVALENCE', compatibility: 'COMPATIBLE', expectedLabel: 'ENTAILMENT', deterministicFallback: 'PARTIAL' },
    { id: 'FIXTURE-02', evidenceId: 'FIXTURE-02', language: 'en', family: 'PARAPHRASE', compatibility: 'COMPATIBLE', expectedLabel: 'ENTAILMENT', deterministicFallback: 'PARTIAL' },
  ];
  const result = await context.runPhase('reuse-delta', selected);
  assert.equal(result.results.length, 2);
  assert.deepEqual([...result.results].map((entry) => entry.inferenceCalls), [1, 1]);
  assert.deepEqual([...result.results].map((entry) => entry.inferResultsReceived), [1, 1]);
  assert.equal(processRecord.inferRequests, 2);
  assert.equal(processRecord.inferResultsReceived, 2);
  assert.deepEqual(journal.filter((entry) => entry.status === 'INFER_RESULT_RECEIVED').map((entry) => entry.fixtureId), ['FIXTURE-01', 'FIXTURE-02']);
  console.log('ADS014_R7_REUSE_DELTA: PASS — one worker, two fixture-specific infer/result deltas');
})().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
