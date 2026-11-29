import { createHash } from 'node:crypto';
import type { DecisionInput, DecisionResult } from '../decision-core/types.js';
import { evaluateDecision } from '../decision-core/engine.js';
import { canonicalize } from '../decision-core/canonical.js';
import { createEvidenceSnapshot, type EvidenceAdapterRequest, type EvidenceSnapshot, type InMemoryEvidenceAdapterRegistry, type PolicySnapshot } from '../evidence/adapters.js';
import type { LocalMemoryService, MemorySearchResult } from '../../knowledge/localMemoryService.js';
import { G1MemoryEvidenceAdapter } from './memoryAdapter.js';
import { G1_SPECIALISTS, type G1SpecialistResult } from './specialist.js';
import { G1_CAPABILITY_INDEX } from './catalog.js';
import { buildG1RoutingUnits, type G1IntakeRequirement } from './router.js';
import type { G1Registry } from './registry.js';
import { evaluateWithRealNliBridge, type RealNliBridgeEvaluation, type RealNliBridgeOptions, type RealNliInferencePort } from '../nli/realNliBridge.js';

export interface G1RuntimeInput extends Omit<DecisionInput, 'routing' | 'registry' | 'evidence'> {
  readonly intake: readonly G1IntakeRequirement[];
  readonly registry: G1Registry;
}

export interface G1RuntimeResult {
  readonly decision: DecisionResult;
  readonly evidenceSnapshot: EvidenceSnapshot;
  readonly specialists: readonly G1SpecialistResult[];
}

export interface G1RuntimeOptions { readonly realNliEnabled?: boolean; }

/** Pure composition boundary. It never invokes Copilot, writes memory, loads NLI or authorizes execution. */
export class G1Runtime {
  private readonly memoryAdapter = new G1MemoryEvidenceAdapter();

  public constructor(private readonly evidenceRegistry: InMemoryEvidenceAdapterRegistry, private readonly options: G1RuntimeOptions = {}) {}

  /** NLI remains an optional semantic adapter; it cannot be reached from the default bootstrap. */
  public async evaluateWithNli(input: DecisionInput, adapter: RealNliInferencePort, options: RealNliBridgeOptions): Promise<RealNliBridgeEvaluation> {
    if (this.options.realNliEnabled !== true) throw new Error('G1_REAL_NLI_EXECUTION_DISABLED');
    return evaluateWithRealNliBridge(input, this.evidenceRegistry, adapter, options);
  }

  public evaluate(input: G1RuntimeInput, policy?: PolicySnapshot): G1RuntimeResult {
    const routing = buildG1RoutingUnits(input.intake, input.registry);
    const specialists = [...new Set(input.intake.flatMap(item => item.capabilityIds.map(capabilityId => input.registry.records.get(capabilityId)?.capabilityId).filter((id): id is string => id !== undefined)))].map(capabilityId => capabilityId);
    const evaluated = this.evaluateRecords(input, routing, policy, []);
    const results = [...G1_SPECIALISTS.values()]
      .filter(specialist => specialists.some(capabilityId => G1_CAPABILITY_INDEX.get(capabilityId)?.domainId === specialist.domainId))
      .map(specialist => specialist.assess({ context: input.context, requirements: input.requirements, intake: input.intake, evidence: evaluated.snapshot.evidence, registry: input.registry }));
    return Object.freeze({ decision: evaluated.decision, evidenceSnapshot: evaluated.snapshot, specialists: Object.freeze(results) });
  }

  public async evaluateFromMemory(input: G1RuntimeInput, memory: Pick<LocalMemoryService, 'search'>, policy?: PolicySnapshot): Promise<G1RuntimeResult> {
    const request = input.context.originalRequest?.trim();
    if (!request) return this.evaluate(input, policy);
    const result = await memory.search(request, 'ORIGINAL');
    return this.evaluateWithMemoryResult(input, result, policy);
  }

  public evaluateWithMemoryResult(input: G1RuntimeInput, result: MemorySearchResult, policy?: PolicySnapshot): G1RuntimeResult {
    const request = input.context.originalRequest?.trim();
    if (!request) return this.evaluate(input, policy);
    const records = input.intake.flatMap(item => item.capabilityIds.map(capabilityId => this.memoryAdapter.toEvidence({ result, workspaceId: input.context.workspaceId, asOf: input.context.asOf, policyVersion: input.context.policyVersion ?? 'r8-09-c.0.2', requirementId: item.requirementId, capabilityId }))).filter((record): record is NonNullable<typeof record> => record !== undefined);
    const routing = buildG1RoutingUnits(input.intake, input.registry);
    const evaluated = this.evaluateRecords(input, routing, policy, records);
    const results = [...G1_SPECIALISTS.values()]
      .filter(specialist => input.intake.some(item => item.capabilityIds.some(capabilityId => G1_CAPABILITY_INDEX.get(capabilityId)?.domainId === specialist.domainId)))
      .map(specialist => specialist.assess({ context: input.context, requirements: input.requirements, intake: input.intake, evidence: evaluated.snapshot.evidence, registry: input.registry }));
    return Object.freeze({ decision: evaluated.decision, evidenceSnapshot: evaluated.snapshot, specialists: Object.freeze(results) });
  }

  private evaluateRecords(input: G1RuntimeInput, routing: ReturnType<typeof buildG1RoutingUnits>, policy: PolicySnapshot | undefined, additionalRecords: readonly import('../evidence/adapters.js').SyntheticEvidenceRecord[]): { readonly snapshot: EvidenceSnapshot; readonly decision: DecisionResult } {
    const request: EvidenceAdapterRequest = { workspaceId: input.context.workspaceId, asOf: input.context.asOf, policyVersion: input.context.policyVersion ?? 'r8-09-c.0.2', requirementIds: input.requirements.map(item => item.id), purpose: input.context.purpose, policy, registry: input.registry.snapshot };
    const records = [...this.evidenceRegistry.collect(request), ...additionalRecords];
    const snapshot = createEvidenceSnapshot(request, records);
    const snapshotRefs = { evidenceSnapshotId: snapshot.snapshotId, policySnapshotId: digest(snapshot.policy), specialistRegistrySnapshotId: digest({ snapshot: input.registry.snapshot, qualificationProvenanceSnapshotId: input.registry.qualificationProvenanceSnapshotId }) };
    const decision = evaluateDecision({ ...input, evidence: snapshot.evidence, routing, registry: input.registry.snapshot, snapshotRefs });
    return Object.freeze({ snapshot, decision });
  }
}

function digest(value: unknown): string { return `sha256:${createHash('sha256').update(JSON.stringify(canonicalize(value)), 'utf8').digest('hex')}`; }
