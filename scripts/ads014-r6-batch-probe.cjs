'use strict';
const assert = require('node:assert/strict');

(async () => {
  const module = await import(require('node:url').pathToFileURL(require('node:path').resolve(__dirname, 'ads014-batch32.mjs')).href);
  const fixtureModule = process.argv[2];
  if (!fixtureModule) throw new Error('FIXTURE_MODULE_REQUIRED');
  const { ADS013_R1_PILOT_FIXTURES: fixtures } = await import(require('node:url').pathToFileURL(require('node:path').resolve(fixtureModule)).href);
  const plan = module.prepareBatch32Plan(fixtures);
  assert.equal(plan.enabled, false);
  assert.equal(plan.status, 'DISABLED_PENDING_SEPARATE_HUMAN_AUTHORIZATION');
  assert.equal(plan.execution, 'NOT_STARTED');
  assert.equal(plan.cases.length, 32);
  assert.equal(plan.eligibleForInference, 28);
  assert.equal(plan.incompatibleCases, 4);
  const swapped = structuredClone(fixtures); swapped[0].premise += ' tampered';
  assert.throws(() => module.prepareBatch32Plan(swapped), /BATCH32_FROZEN_SNAPSHOT_MISMATCH/);
  const forged = Array.from({ length: 32 }, (_, i) => ({ id: `FORGED-${i}`, language: 'pt-BR', family: 'MADE_UP', dataset: 'ads-013-r1-pilot', datasetVersion: '1.1.0', compatibility: 'UNKNOWN', expectedInferenceCalls: 999 }));
  assert.throws(() => module.prepareBatch32Plan(forged), /BATCH32_/);
  assert.throws(() => module.prepareBatch32Plan(fixtures.slice(0, 31)), /BATCH32_FIXTURE_COUNT_INVALID/);
  console.log('ADS-014-R6_BATCH32_PROBE: 5/5 PASS');
})().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
