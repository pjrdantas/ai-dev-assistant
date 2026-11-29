/** R8-04 experimental boundary. This module is not imported by production. */
export type NliLabel = 'ENTAILMENT' | 'CONTRADICTION' | 'NEUTRAL' | 'UNAVAILABLE';
export type HybridClassification = 'FULL' | 'PARTIAL' | 'NONE';
export type FallbackClassification = HybridClassification | 'UNAVAILABLE';
export type DeterministicStatus = 'VERIFIED' | 'CONTRADICTED' | 'UNKNOWN';
export type RequirementAssessment = 'SATISFIED' | 'CONTRADICTED' | 'UNKNOWN';
export type NliDatasetId = 'calibration' | 'holdout' | 'r8-02-b' | 'ads-013-r1-pilot';

export interface EvidenceProvenance {
  readonly caseId: string;
  readonly dataset: NliDatasetId;
  readonly language: 'pt' | 'pt-BR' | 'en';
  readonly domain: string;
  readonly evidenceSource: 'frozen-fixture' | 'workspace-observation' | 'future-model-run' | 'new-synthetic-pilot';
}
export interface InferenceRequest {
  readonly requirementId: string;
  readonly requirement: string;
  readonly evidence: string;
  readonly context?: string;
  readonly conditions?: readonly string[];
  readonly provenance: EvidenceProvenance;
}
export interface InferenceResult {
  readonly label: NliLabel;
  readonly confidence?: number;
  readonly scoreMargin?: number;
  readonly provenance: EvidenceProvenance;
  readonly latencyMs: number;
  readonly adapter: { readonly name: string; readonly version?: string };
}
export interface SemanticInferenceAdapter { readonly name: string; infer(request: InferenceRequest): Promise<InferenceResult>; }
export interface DeterministicContract { readonly name: string; readonly status: DeterministicStatus; readonly mandatory: boolean; }
export interface HybridPolicyInput { readonly fallbackClassification: FallbackClassification; readonly deterministicContracts: readonly DeterministicContract[]; readonly inference: InferenceResult; }
export interface HybridPolicyDecision { readonly classification: HybridClassification; readonly reasonCodes: readonly string[]; readonly assessment: 'SATISFIED' | 'CONTRADICTED' | 'UNKNOWN' | 'ABSTAINED'; }
export interface EvaluationCase extends InferenceRequest {
  /** Fixture-only identity; never sent to the adapter. */
  readonly scenarioId: string;
  readonly deterministicContracts: readonly DeterministicContract[];
  readonly expectedLabel: Exclude<NliLabel, 'UNAVAILABLE'>;
  readonly expectedClassification: HybridClassification;
  readonly expectedAssessment: RequirementAssessment;
  readonly adversarial: boolean;
}
