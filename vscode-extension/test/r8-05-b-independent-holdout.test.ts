import test from 'node:test';
import assert from 'node:assert/strict';
import { r8_05_b_independent_holdout } from './fixtures/experimental-nli/r8-05-b-independent-holdout.js';
import { validateR805BHoldout } from './fixtures/experimental-nli/r8-05-b-validation.js';

const approvedSingleRequirementCaseIds = new Set(['r8-05-b-pt-037', 'r8-05-b-pt-041', 'r8-05-b-pt-048', 'r8-05-b-en-024', 'r8-05-b-en-030']);

test('R8-05-B has an independent 100-case multilingual holdout', () => {
  const report = validateR805BHoldout(r8_05_b_independent_holdout);
  assert.equal(report.valid, true, report.issues.join('; '));
  assert.equal(report.cases, 100);
  assert.deepEqual(report.languages, { pt: 50, en: 50 });
  assert.ok(report.adversarialCases >= 20);
  assert.deepEqual(report.duplicateCaseIds, []);
  assert.deepEqual(report.duplicateRequirementIds, []);
  assert.deepEqual(report.duplicateRequestEvidencePairs, []);
  assert.deepEqual(report.nearDuplicateTemplatePairs, []);
  assert.deepEqual(report.duplicateScenarioFamilies, []);
  assert.deepEqual(report.reusedLegacyFamilies, []);
  assert.equal(report.missingFullCoverage, false);
  assert.equal(report.uniformRequirementCount, false);
  assert.deepEqual(report.nonPendingReviewStatuses, []);
});

test('R8-05-B records adjudicated requirement cardinality, explicit labels, and review candidates', () => {
  const singleRequirementCaseIds = new Set(r8_05_b_independent_holdout.filter((item) => item.requirements.length === 1).map((item) => item.caseId));
  assert.deepEqual([...singleRequirementCaseIds].sort(), [...approvedSingleRequirementCaseIds].sort());
  assert.ok(r8_05_b_independent_holdout.every((item) => item.requirements.length >= 1));
  assert.ok(r8_05_b_independent_holdout.every((item) => approvedSingleRequirementCaseIds.has(item.caseId) ? item.requirements.length === 1 : item.requirements.length >= 2));
  assert.ok(r8_05_b_independent_holdout.some((item) => item.requirements.length !== 2));
  assert.ok(r8_05_b_independent_holdout.every((item) => item.requirements.every((requirement) => ['SATISFIED', 'MISSING', 'CONTRADICTED', 'UNKNOWN'].includes(requirement.assessment))));
  assert.ok(r8_05_b_independent_holdout.some((item) => item.requirements.some((requirement) => requirement.assessment === 'UNKNOWN')));
  assert.ok(r8_05_b_independent_holdout.some((item) => item.humanReviewRequired));
});

test('R8-05-B validation documents its semantic-independence limitation', () => {
  const report = validateR805BHoldout(r8_05_b_independent_holdout);
  assert.equal(report.valid, true);
  assert.equal(report.duplicateScenarioFamilies.length, 0);
  // A passing structural report is not evidence that a human found no semantic relation.
  assert.ok(report.ambiguousCases.length > 0);
  assert.equal(report.missingFullCoverage, false);
});
