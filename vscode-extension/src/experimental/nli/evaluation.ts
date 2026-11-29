import type { EvaluationCase, FallbackClassification, HybridClassification, InferenceRequest, NliLabel, SemanticInferenceAdapter } from './contracts.js';
import { applyHybridPolicy } from './hybridPolicy.js';

export interface EvaluationMetrics {
  readonly cases: number; readonly fullPrecision: number; readonly fullRecall: number; readonly falseFullCount: number; readonly falseFullRate: number;
  readonly partialPrecision: number; readonly partialRecall: number; readonly contradictionPrecision: number; readonly contradictionRecall: number;
  readonly unknownRate: number; readonly abstentionRate: number; readonly warmLatencyMs: { readonly mean: number; readonly p95: number; readonly max: number };
  readonly byLanguage: Readonly<Record<string, { readonly cases: number; readonly accuracy: number }>>;
  readonly byDomain: Readonly<Record<string, { readonly cases: number; readonly accuracy: number }>>;
  readonly assessments: AssessmentEvaluation;
}
export interface AssessmentEvaluation { readonly expected: number; readonly predicted: number; readonly matched: number; readonly mismatched: number; readonly missing: readonly string[]; readonly extra: readonly string[]; readonly accuracy: number; }
export interface EvaluationRun { readonly metrics: EvaluationMetrics; readonly predictions: readonly { readonly caseId: string; readonly requirementId: string; readonly label: NliLabel; readonly classification: HybridClassification; readonly assessment: string }[]; }

function binary(expected: readonly string[], actual: readonly string[], positive: string): { precision: number; recall: number } {
  let tp = 0; let fp = 0; let fn = 0;
  expected.forEach((value, index) => { const e = value === positive; const a = actual[index] === positive; if (e && a) tp += 1; else if (!e && a) fp += 1; else if (e && !a) fn += 1; });
  return { precision: tp + fp === 0 ? 0 : tp / (tp + fp), recall: tp + fn === 0 ? 0 : tp / (tp + fn) };
}
function percentile(values: readonly number[], fraction: number): number { const sorted = [...values].sort((a, b) => a - b); return sorted.length === 0 ? 0 : sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))] ?? 0; }
function normalize(value: string): string { return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase(); }
function pairKey(item: EvaluationCase): string { return `${normalize(item.requirement)}\u0000${normalize(item.evidence)}`; }

export interface IndependenceReport { readonly valid: boolean; readonly cases: number; readonly distinctScenariosDemonstrable: number; readonly duplicateEvaluationPairCount: number; readonly repeatedCalibrationSeedCount: number; readonly templateGeneratedRepetitionCount: number; readonly issues: readonly string[]; }

/** Derives fallback only from deterministic observations; no gold field is consulted. */
export function deriveFallbackClassification(contracts: readonly EvaluationCase['deterministicContracts'][number][]): FallbackClassification {
  if (contracts.length === 0) return 'UNAVAILABLE';
  if (contracts.some((contract) => contract.status === 'CONTRADICTED')) return 'PARTIAL';
  if (contracts.every((contract) => contract.status === 'VERIFIED')) return 'FULL';
  return 'PARTIAL';
}

/** Flags exact duplicate pairs and repeated fixture scenarios; wording alone is not independence evidence. */
export function validateDatasetIndependence(holdout: readonly EvaluationCase[], calibration: readonly EvaluationCase[] = []): IndependenceReport {
  const groups = new Map<string, EvaluationCase[]>();
  for (const item of holdout) { const key = pairKey(item); groups.set(key, [...(groups.get(key) ?? []), item]); }
  const duplicateGroups = [...groups.values()].filter((group) => group.length > 1);
  const calibrationScenarioIds = new Set(calibration.map((item) => item.scenarioId));
  const repeatedCalibrationSeedCount = holdout.filter((item) => calibrationScenarioIds.has(item.scenarioId)).length;
  const templateGeneratedRepetitionCount = duplicateGroups.reduce((sum, group) => sum + group.length - 1, 0);
  const issues: string[] = [];
  if (repeatedCalibrationSeedCount > 0) issues.push(`${repeatedCalibrationSeedCount} holdout cases reuse calibration scenario seeds`);
  if (duplicateGroups.length > 0) issues.push(`${templateGeneratedRepetitionCount} holdout cases repeat an evaluation pair`);
  if (duplicateGroups.length > 0) issues.push('different wording/language is not treated as proof of semantic independence');
  return { valid: issues.length === 0, cases: holdout.length, distinctScenariosDemonstrable: groups.size, duplicateEvaluationPairCount: templateGeneratedRepetitionCount, repeatedCalibrationSeedCount, templateGeneratedRepetitionCount, issues };
}

function cloneCase(item: EvaluationCase): EvaluationCase { return { ...item, conditions: item.conditions ? [...item.conditions] : undefined, provenance: { ...item.provenance }, deterministicContracts: item.deterministicContracts.map((contract) => ({ ...contract })) }; }
function deepFreeze<T>(value: T): T { if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child); } return value; }
function inferenceRequest(item: EvaluationCase): InferenceRequest { return deepFreeze({ requirementId: item.requirementId, requirement: item.requirement, evidence: item.evidence, context: item.context, conditions: item.conditions, provenance: item.provenance }); }

/** Executes an adapter against a frozen, gold-free request and evaluates gold separately. */
export async function evaluateDataset(cases: readonly EvaluationCase[], adapter: SemanticInferenceAdapter): Promise<EvaluationRun> {
  const outputs: { caseItem: EvaluationCase; label: NliLabel; classification: HybridClassification; assessment: string; latencyMs: number }[] = [];
  for (const original of cases) {
    const caseItem = cloneCase(original);
    const result = await adapter.infer(inferenceRequest(caseItem));
    const decision = applyHybridPolicy({ fallbackClassification: deriveFallbackClassification(caseItem.deterministicContracts), deterministicContracts: caseItem.deterministicContracts, inference: result });
    outputs.push({ caseItem, label: result.label, classification: decision.classification, assessment: decision.assessment, latencyMs: result.latencyMs });
  }
  const expectedClasses = cases.map((item) => item.expectedClassification); const actualClasses = outputs.map((item) => item.classification);
  const expectedLabels = cases.map((item) => item.expectedLabel); const actualLabels = outputs.map((item) => item.label);
  const full = binary(expectedClasses, actualClasses, 'FULL'); const partial = binary(expectedClasses, actualClasses, 'PARTIAL'); const contradiction = binary(expectedLabels, actualLabels, 'CONTRADICTION');
  const group = (key: 'language' | 'domain') => Object.fromEntries([...new Set(cases.map((item) => item.provenance[key]))].map((value) => { const indexes = cases.map((item, index) => item.provenance[key] === value ? index : -1).filter((index) => index >= 0); return [value, { cases: indexes.length, accuracy: indexes.filter((index) => expectedClasses[index] === actualClasses[index]).length / indexes.length }]; }));
  const latencies = outputs.map((item) => item.latencyMs);
  const expectedRequirements = new Map(cases.map((item) => [item.requirementId, item.expectedAssessment]));
  const predictedRequirements = new Map(outputs.map((item) => [item.caseItem.requirementId, item.assessment]));
  const missing = [...expectedRequirements.keys()].filter((id) => !predictedRequirements.has(id));
  const extra = [...predictedRequirements.keys()].filter((id) => !expectedRequirements.has(id));
  const matched = [...expectedRequirements.entries()].filter(([id, expected]) => predictedRequirements.get(id) === expected).length;
  const assessments: AssessmentEvaluation = { expected: expectedRequirements.size, predicted: predictedRequirements.size, matched, mismatched: expectedRequirements.size - missing.length - matched, missing, extra, accuracy: expectedRequirements.size === 0 ? 0 : matched / expectedRequirements.size };
  return { metrics: {
    cases: cases.length, fullPrecision: full.precision, fullRecall: full.recall,
    falseFullCount: outputs.filter((item, index) => item.classification === 'FULL' && expectedClasses[index] !== 'FULL').length,
    falseFullRate: outputs.filter((item) => item.classification === 'FULL' && item.caseItem.expectedClassification !== 'FULL').length / Math.max(1, outputs.filter((item) => item.classification === 'FULL').length),
    partialPrecision: partial.precision, partialRecall: partial.recall, contradictionPrecision: contradiction.precision, contradictionRecall: contradiction.recall,
    unknownRate: outputs.filter((item) => item.assessment === 'UNKNOWN').length / Math.max(1, cases.length), abstentionRate: outputs.filter((item) => item.label === 'UNAVAILABLE').length / Math.max(1, cases.length),
    warmLatencyMs: { mean: latencies.reduce((sum, value) => sum + value, 0) / Math.max(1, latencies.length), p95: percentile(latencies, 0.95), max: Math.max(0, ...latencies) }, byLanguage: group('language'), byDomain: group('domain'), assessments,
  }, predictions: outputs.map((item) => ({ caseId: item.caseItem.provenance.caseId, requirementId: item.caseItem.requirementId, label: item.label, classification: item.classification, assessment: item.assessment })) };
}
