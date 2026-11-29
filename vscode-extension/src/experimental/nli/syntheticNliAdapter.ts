import type { InferenceRequest, InferenceResult, NliLabel, SemanticInferenceAdapter } from './contracts.js';

export type SyntheticFailure = 'UNAVAILABLE' | 'TIMEOUT' | 'CANCELLED' | 'EXCEPTION' | 'MALFORMED' | 'MISSING_PROVENANCE' | 'INCOMPATIBLE_VERSION';
export type ConfidenceClass = 'LOW' | 'ADEQUATE' | 'UNKNOWN';
export interface SyntheticNliOutcome {
  readonly label?: NliLabel;
  readonly confidence?: number;
  readonly confidenceClass?: ConfidenceClass;
  readonly scoreMargin?: number;
  readonly failure?: SyntheticFailure;
}
export interface SyntheticNliAdapterOptions {
  readonly name?: string;
  readonly version?: string;
  readonly defaultOutcome?: SyntheticNliOutcome;
  readonly outcomes?: Readonly<Record<string, SyntheticNliOutcome>>;
}
export interface SyntheticInferenceResult extends InferenceResult {
  readonly binding?: string;
  readonly confidenceClass?: ConfidenceClass;
  readonly failure?: SyntheticFailure;
}
/** Explicit simulated port; not a qualification of any real adapter/model. */
export interface SimulatedInferencePort extends SemanticInferenceAdapter {
  readonly simulationOnly: true;
  readonly version: string;
  infer(request: InferenceRequest, signal?: AbortSignal): Promise<SyntheticInferenceResult>;
}
export class SyntheticNliAdapter implements SimulatedInferencePort {
  public readonly simulationOnly = true as const;
  public readonly name: string;
  public readonly version: string;
  private readonly outcomes: Readonly<Record<string, SyntheticNliOutcome>>;
  private readonly defaultOutcome: SyntheticNliOutcome;
  public constructor(options: SyntheticNliAdapterOptions = {}) {
    this.name = options.name ?? 'synthetic-nli';
    this.version = options.version ?? 'r8-09-e.simulated.1';
    this.outcomes = structuredClone(options.outcomes ?? {});
    this.defaultOutcome = structuredClone(options.defaultOutcome ?? { label: 'NEUTRAL', confidenceClass: 'UNKNOWN' });
  }
  public async infer(request: InferenceRequest, signal?: AbortSignal): Promise<SyntheticInferenceResult> {
    const outcome = Object.hasOwn(this.outcomes, request.requirementId) ? this.outcomes[request.requirementId]! : this.defaultOutcome;
    const base = { provenance: request.provenance, latencyMs: 0, adapter: { name: this.name, version: this.version }, binding: request.context };
    if (signal?.aborted || outcome.failure === 'CANCELLED') return { ...base, label: 'UNAVAILABLE', failure: 'CANCELLED' };
    if (outcome.failure === 'TIMEOUT' || outcome.failure === 'UNAVAILABLE') return { ...base, label: 'UNAVAILABLE', failure: outcome.failure };
    if (outcome.failure === 'EXCEPTION') throw new Error('SYNTHETIC_NLI_EXCEPTION');
    if (outcome.failure === 'MALFORMED') return { ...base, label: 'NOT_A_LABEL' } as unknown as SyntheticInferenceResult;
    if (outcome.failure === 'MISSING_PROVENANCE') return { ...base, label: 'NEUTRAL', confidenceClass:'ADEQUATE', provenance:undefined } as unknown as SyntheticInferenceResult;
    if (outcome.failure === 'INCOMPATIBLE_VERSION') return { ...base, label: 'NEUTRAL', confidenceClass:'ADEQUATE', adapter: { name: this.name, version: 'foreign-version' } };
    return { ...base, label: outcome.label ?? 'NEUTRAL', confidence: outcome.confidence, scoreMargin: outcome.scoreMargin, confidenceClass: outcome.confidenceClass ?? 'UNKNOWN' };
  }
}
