import type { MemorySearchResult } from '../../knowledge/localMemoryService.js';
import { syntheticRecord, type SyntheticEvidenceRecord } from '../evidence/adapters.js';
import type { Evidence } from '../decision-core/types.js';

export interface G1MemoryEvidenceRequest {
  readonly result: MemorySearchResult;
  readonly workspaceId: string;
  readonly asOf: string;
  readonly policyVersion: string;
  readonly requirementId: string;
  readonly capabilityId: string;
}

/** Converts local-memory output into auditable textual evidence only. */
export class G1MemoryEvidenceAdapter {
  public readonly adapterId = 'g1-local-memory';
  public readonly sourceKind = 'LOCAL_MEMORY' as const;

  public toEvidence(request: G1MemoryEvidenceRequest): SyntheticEvidenceRecord | undefined {
    if (request.result.memoryUnavailable || request.result.reusableSolution === undefined) return undefined;
    const memoryId = request.result.memoryId ?? 'anonymous-result';
    const evidence: Evidence = {
      id: `g1-memory:${memoryId}:${request.requirementId}:${request.capabilityId}`,
      requirementIds: [request.requirementId],
      workspaceId: request.workspaceId,
      source: 'TEXTUAL',
      provenance: `${this.adapterId}|memory:${memoryId}|match:${request.result.matchType}|capability:${request.capabilityId}`,
      valid: true,
      integrity: 'VALID',
      compatibility: request.result.contextCompatible ? 'COMPATIBLE' : 'UNKNOWN',
      eligible: 'ELIGIBLE',
      validity: 'VALID',
      purpose: 'INFORMATIONAL',
      executionObserved: false,
      sufficiency: 'INSUFFICIENT',
    };
    return syntheticRecord(this.adapterId, this.sourceKind, evidence, request.result.reusableSolution, 'INFORMATIONAL', { observedAt: request.asOf, policyVersion: request.policyVersion });
  }
}
