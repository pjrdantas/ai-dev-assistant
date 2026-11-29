import { createHash } from 'node:crypto';

const TASK_ID = 'ADS-014-R7';
const DATASET = 'ads-013-r1-pilot';
const DATASET_VERSION = '1.1.0';
const EXPECTED_SNAPSHOT_SHA256 = 'aed777f764d4a293c42ccf5d16e87f4c8d3dd8df472de4c58768ce5c4c84c35d';
const KEYS = Object.freeze(['id','language','family','dataset','datasetVersion','domain','evidenceId','premise','hypothesis','expectedLabel','deterministicFallback','evidenceSufficiency','compatibility','secondRequirement','expectedInferenceCalls']);
const FAMILIES = Object.freeze(['EQUIVALENCE','PARAPHRASE','NEGATION','CONTRADICTION','NEUTRAL','VERSION_INCOMPATIBILITY','PARTIAL_SATISFACTION','INSUFFICIENT_EVIDENCE']);

function validateFixtures(fixtures) {
  if (!Array.isArray(fixtures) || fixtures.length !== 32) throw new Error('BATCH32_FIXTURE_COUNT_INVALID');
  if (fixtures.some((f) => !f || typeof f !== 'object' || Object.keys(f).length !== KEYS.length || KEYS.some((key) => !Object.hasOwn(f, key)))) throw new Error('BATCH32_FIELDS_INVALID');
  if (fixtures.some((f, i) => f.id !== `ADS013-R1-${i < 16 ? 'pt-BR' : 'en'}-${String((i % 16) + 1).padStart(2, '0')}` || f.language !== (i < 16 ? 'pt-BR' : 'en') || f.family !== FAMILIES[Math.floor((i % 16) / 2)])) throw new Error('BATCH32_ORDER_OR_FAMILY_INVALID');
  if (fixtures.some((f) => f.dataset !== DATASET || f.datasetVersion !== DATASET_VERSION || f.domain !== 'software-engineering' || typeof f.premise !== 'string' || typeof f.hypothesis !== 'string' || !f.premise.trim() || !f.hypothesis.trim())) throw new Error('BATCH32_DATASET_INVALID');
  if (fixtures.some((f) => f.compatibility !== (f.family === 'VERSION_INCOMPATIBILITY' ? 'INCOMPATIBLE' : 'COMPATIBLE') || f.expectedInferenceCalls !== (f.compatibility === 'INCOMPATIBLE' ? 0 : 1))) throw new Error('BATCH32_PREINFERENCE_GATE_INVALID');
  const snapshotSha256 = createHash('sha256').update(JSON.stringify(fixtures.map((f) => KEYS.map((key) => f[key])))).digest('hex');
  if (snapshotSha256 !== EXPECTED_SNAPSHOT_SHA256) throw new Error('BATCH32_FROZEN_SNAPSHOT_MISMATCH');
  return Object.freeze(fixtures.map((fixture) => Object.freeze({ id: fixture.id, language: fixture.language, family: fixture.family, compatibility: fixture.compatibility, expectedInferenceCalls: fixture.expectedInferenceCalls })));
}

export function prepareBatch32Plan(fixtures) {
  const cases = validateFixtures(fixtures);
  return Object.freeze({ taskId: TASK_ID, dataset: DATASET, datasetVersion: DATASET_VERSION, snapshotSha256: EXPECTED_SNAPSHOT_SHA256, enabled: false, status: 'DISABLED_PENDING_SEPARATE_HUMAN_AUTHORIZATION', cases, execution: 'NOT_STARTED', eligibleForInference: cases.filter((c) => c.expectedInferenceCalls === 1).length, incompatibleCases: cases.filter((c) => c.expectedInferenceCalls === 0).length });
}

if (import.meta.url === `file://${process.argv[1]?.replaceAll('\\', '/')}`) {
  console.log(JSON.stringify({ taskId: TASK_ID, enabled: false, status: 'DISABLED_PENDING_SEPARATE_HUMAN_AUTHORIZATION', execution: 'NOT_STARTED' }));
}
