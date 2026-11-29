import test from 'node:test';
import assert from 'node:assert/strict';
import { applyHybridPolicy } from '../src/experimental/nli/hybridPolicy.js';
import { deriveFallbackClassification, evaluateDataset, validateDatasetIndependence } from '../src/experimental/nli/evaluation.js';
import type { InferenceResult, SemanticInferenceAdapter } from '../src/experimental/nli/contracts.js';
import { calibrationCases, holdoutCases, r8_02_b_cases } from './fixtures/experimental-nli/datasets.js';

function result(label: InferenceResult['label'], request: { provenance: InferenceResult['provenance'] }): InferenceResult { return { label, provenance: request.provenance, latencyMs: 0.2, confidence: undefined, scoreMargin: undefined, adapter: { name: 'test-unavailable-adapter' } }; }
const unavailableAdapter: SemanticInferenceAdapter = { name: 'unavailable', async infer(request) { return result('UNAVAILABLE', request); } };

test('R8-04 freezes separate calibration, 120-case balanced holdout and R8-02-B datasets', () => {
  assert.equal(calibrationCases.length, 12); assert.equal(holdoutCases.length, 120); assert.ok(r8_02_b_cases.length > 50);
  assert.equal(holdoutCases.filter((item) => item.provenance.language === 'pt').length, 60);
  assert.equal(holdoutCases.filter((item) => item.provenance.language === 'en').length, 60);
  assert.equal(new Set(holdoutCases.map((item) => item.provenance.caseId)).size, 120);
  assert.ok(holdoutCases.filter((item) => item.adversarial).length >= 20);
  assert.ok(holdoutCases.every((item) => item.expectedLabel === 'ENTAILMENT' || item.expectedLabel === 'CONTRADICTION' || item.expectedLabel === 'NEUTRAL'));
  assert.equal(new Set(r8_02_b_cases.map((item) => item.requirementId)).size, r8_02_b_cases.length);
});

test('R8-05 detects that the legacy holdout repeats calibration seeds and template pairs', () => {
  const report = validateDatasetIndependence(holdoutCases, calibrationCases);
  assert.equal(report.valid, false);
  assert.equal(report.cases, 120);
  assert.equal(report.distinctScenariosDemonstrable, 24);
  assert.equal(report.duplicateEvaluationPairCount, 96);
  assert.equal(report.repeatedCalibrationSeedCount, 120);
  assert.ok(report.issues.some((issue) => issue.includes('wording/language')));
});

test('R8-05 derives fallback from deterministic evidence and reports unavailable without it', () => {
  assert.equal(deriveFallbackClassification([]), 'UNAVAILABLE');
  assert.equal(deriveFallbackClassification([{ name: 'observed contract', status: 'VERIFIED', mandatory: true }]), 'FULL');
  assert.equal(deriveFallbackClassification([{ name: 'observed contract', status: 'UNKNOWN', mandatory: true }]), 'PARTIAL');
});

test('policy blocks FULL on deterministic contradiction and unknown mandatory contract', () => {
  const base = { provenance: holdoutCases[0]!.provenance, latencyMs: 1, adapter: { name: 'future' }, label: 'ENTAILMENT' as const };
  const contradiction = applyHybridPolicy({ fallbackClassification: 'FULL', inference: base, deterministicContracts: [{ name: 'HTTP status contract', status: 'CONTRADICTED', mandatory: true }] });
  const unknown = applyHybridPolicy({ fallbackClassification: 'FULL', inference: base, deterministicContracts: [{ name: 'scope', status: 'UNKNOWN', mandatory: true }] });
  assert.equal(contradiction.classification, 'PARTIAL'); assert.equal(unknown.classification, 'PARTIAL');
  assert.equal('action' in contradiction, false);
  assert.equal('action' in unknown, false);
});

test('R8-05 NLI decisions never authorize an external action', () => {
  const decision = applyHybridPolicy({ fallbackClassification: 'FULL', inference: { ...result('ENTAILMENT', { provenance: holdoutCases[0]!.provenance }), label: 'ENTAILMENT' }, deterministicContracts: [{ name: 'verified', status: 'VERIFIED', mandatory: true }] });
  assert.equal(decision.classification, 'FULL');
  assert.equal('action' in decision, false);
  assert.equal('authorize' in decision, false);
});

test('unavailable adapter preserves fallback and exposes abstention metrics', async () => {
  const run = await evaluateDataset(calibrationCases, unavailableAdapter);
  assert.equal(run.metrics.cases, 12); assert.equal(run.metrics.abstentionRate, 1); assert.equal(run.metrics.falseFullCount, 0);
  assert.ok(run.predictions.every((prediction) => prediction.label === 'UNAVAILABLE'));
  assert.equal(run.predictions[0]?.classification, 'NONE');
  assert.equal(run.metrics.assessments.expected, 12);
  assert.equal(run.metrics.assessments.predicted, 12);
  assert.equal(run.metrics.assessments.mismatched, 12);
});

test('R8-05 adapter receives no gold fields and cannot mutate the evaluation case', async () => {
  let seenRequirement = '';
  const adapter: SemanticInferenceAdapter = { name: 'mutation-probe', async infer(request) {
    seenRequirement = request.requirement;
    assert.equal(Object.isFrozen(request), true);
    assert.equal('expectedLabel' in request, false);
    assert.equal('expectedClassification' in request, false);
    assert.equal('expectedAssessment' in request, false);
    assert.throws(() => { (request as { evidence: string }).evidence = 'gold mutation'; });
    return result('NEUTRAL', request);
  } };
  const original = calibrationCases[0]!;
  const run = await evaluateDataset([original], adapter);
  assert.equal(seenRequirement, original.requirement);
  assert.equal(original.evidence.includes('gold mutation'), false);
  assert.equal(run.predictions[0]?.classification, 'NONE');
});

test('R8-05 changing gold labels does not change adapter or policy predictions', async () => {
  const adapter: SemanticInferenceAdapter = { name: 'stable-probe', async infer(request) { return result('NEUTRAL', request); } };
  const original = calibrationCases[0]!;
  const changedGold = { ...original, expectedLabel: 'CONTRADICTION' as const, expectedClassification: 'PARTIAL' as const, expectedAssessment: 'CONTRADICTED' as const };
  const [first, second] = await Promise.all([evaluateDataset([original], adapter), evaluateDataset([changedGold], adapter)]);
  assert.deepEqual(first.predictions[0] && { label: first.predictions[0].label, classification: first.predictions[0].classification, assessment: first.predictions[0].assessment }, second.predictions[0] && { label: second.predictions[0].label, classification: second.predictions[0].classification, assessment: second.predictions[0].assessment });
});
