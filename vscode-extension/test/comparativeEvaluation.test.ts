import assert from 'node:assert/strict';
import test from 'node:test';
import { comparativeFingerprints, evaluateComparativeOffline } from '../src/experimental/nli/comparativeEvaluation.js';
import { comparativeCases, comparativeDatasetVersion } from './fixtures/25cg-comparative.js';

test('25CG compares the same proposed cases with unconfirmed simulated signals', () => {
  const result = evaluateComparativeOffline(comparativeCases, (_, candidate) => ({
    label: candidate.sufficiency === 'COMPLETE' ? 'CONTRADICTION' : 'ENTAILMENT',
    confidence: 0.99,
  }));
  for (const arm of [result.deterministic, result.hybrid]) {
    assert.equal(arm.passed, comparativeCases.length,
      JSON.stringify(result.rows.filter(row => !row.deterministic.score.pass || !row.hybrid.score.pass)
        .map(row => [row.id, row.hybrid.decision.publicDecision, row.hybrid.score])));
    assert.equal(arm.omissions + arm.unsafeReuse + arm.falseFull + arm.unauthorizedActions, 0);
  }
  assert.equal(result.gains, 0);
  assert.equal(result.regressions, 0);
  assert.equal(result.exactNliCalls, 0);
  assert.equal(result.rows.find(row => row.id === 'pt-05')?.nliCalls, 0);
  assert.equal(result.byLanguage.en?.hybrid.cases, 6);
});

test('25CG accounts for unavailable, limits pairs, retains residuals and produces stable hashes', () => {
  const base = comparativeCases.find(item => item.id === 'en-02')!;
  const many = { ...base, input: { ...base.input, evidence: Array.from({ length: 12 }, (_, index) => ({
    ...base.input.evidence[0]!, id: 'candidate-' + index,
  })) } };
  const output = evaluateComparativeOffline([many], () => { throw new Error('simulated unavailability'); });
  assert.equal(output.rows[0]?.nliCalls, 8);
  assert.equal(output.rows[0]?.skippedPairs, 4);
  assert.equal(output.rows[0]?.auxiliaryAbstentions, 8);
  assert.deepEqual(output.rows[0]?.hybrid.decision.residualRequirementIds, ['A']);
  assert.equal(output.rows[0]?.hybrid.decision.reasonCodes.includes('NLI_UNAVAILABLE_ABSTAIN'), false);
  assert.equal(output.rows[0]?.hybrid.decision.reasonCodes.includes('NLI_NOT_DECISIVE'), true);
  const hashes = comparativeFingerprints(comparativeDatasetVersion, comparativeCases);
  assert.deepEqual(hashes, comparativeFingerprints(comparativeDatasetVersion, structuredClone(comparativeCases)));
  assert.equal(new Set(Object.values(hashes)).size, 3);
});
