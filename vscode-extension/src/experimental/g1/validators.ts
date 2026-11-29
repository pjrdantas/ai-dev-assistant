import type { Evidence } from '../decision-core/types.js';
import { G1_CAPABILITY_INDEX, G1_QUALIFICATION_DATASETS, type G1DomainId } from './catalog.js';

export interface G1DomainValidation {
  readonly domainId: G1DomainId;
  readonly capabilityId: string;
  readonly valid: boolean;
  readonly evidenceRefs: readonly string[];
  readonly validatorRef: string;
  readonly reason: 'DOMAIN_MARKER_MISSING' | 'CAPABILITY_MARKER_MISSING' | 'EVIDENCE_ACCEPTED';
}

const domainMarker = (domainId: G1DomainId): string => `domain:${domainId}`;

/** Domain-specific evidence gate. Free text and unqualified catalog presence never pass. */
export function validateG1Evidence(domainId: G1DomainId, capabilityId: string, evidence: readonly Evidence[]): G1DomainValidation {
  const dataset = G1_QUALIFICATION_DATASETS.find(item => item.domainId === domainId);
  const expectedCase = dataset?.cases.find(item => item.capabilityId === capabilityId);
  const scoped = evidence.filter(item => item.requirementIds.length > 0 && item.provenance !== undefined);
  const domainScoped = scoped.filter(item => item.provenance!.split('|').includes(domainMarker(domainId)));
  const capabilityScoped = domainScoped.filter(item => item.provenance!.split('|').includes(`capability:${capabilityId}`));
  const valid = expectedCase !== undefined && G1_CAPABILITY_INDEX.get(capabilityId)?.domainId === domainId && capabilityScoped.some(item => item.valid === true && item.integrity === 'VALID' && item.compatibility === 'COMPATIBLE' && item.eligible === 'ELIGIBLE' && (item.sufficiency === 'COMPLETE' || item.sufficiency === 'NEGATIVE_PROOF_COMPLETE'));
  return Object.freeze({ domainId, capabilityId, valid, evidenceRefs: Object.freeze(capabilityScoped.map(item => item.id).sort()), validatorRef: `validator:${capabilityId}`, reason: valid ? 'EVIDENCE_ACCEPTED' : domainScoped.length === 0 ? 'DOMAIN_MARKER_MISSING' : 'CAPABILITY_MARKER_MISSING' });
}
