import type { Assessment, Evidence, RequestContext, Requirement } from '../decision-core/types.js';
import { G1_CAPABILITY_INDEX, G1_MANIFESTS, G1_QUALIFICATION_DATASETS, type G1DomainId, type G1Qualification } from './catalog.js';
import type { G1CapabilityStatus, G1Registry } from './registry.js';
import { validateG1Evidence } from './validators.js';
import type { G1IntakeRequirement } from './router.js';

export interface G1SpecialistRequest {
  readonly context: RequestContext;
  readonly requirements: readonly Requirement[];
  readonly intake: readonly G1IntakeRequirement[];
  readonly evidence: readonly Evidence[];
  readonly registry: G1Registry;
}

export interface G1CapabilityAssessment {
  readonly requirementId: string;
  readonly capabilityId: string;
  readonly assessment: Assessment;
  readonly evidenceRefs: readonly string[];
  readonly reasonCodes: readonly string[];
  readonly limitations: readonly string[];
}

export interface G1SpecialistResult {
  readonly specialistId: string;
  readonly specialistVersion: string;
  readonly domainId: G1DomainId;
  readonly capabilityAssessments: readonly G1CapabilityAssessment[];
  readonly evidenceRefs: readonly string[];
  readonly dependencies: readonly string[];
  readonly knowledgeBaseRefs: readonly string[];
  readonly domainRuleRefs: readonly string[];
  readonly technicalValidatorRefs: readonly string[];
  readonly qualificationState: G1Qualification;
  readonly enablement: 'ENABLED' | 'DISABLED';
  readonly availability: 'AVAILABLE' | 'UNAVAILABLE';
  readonly limitations: readonly string[];
  readonly abstentions: readonly string[];
}

export interface DomainSpecialist {
  readonly specialistId: string;
  readonly specialistVersion: string;
  readonly domainId: G1DomainId;
  assess(request: G1SpecialistRequest): G1SpecialistResult;
}

function explicitCapabilityEvidence(evidence: readonly Evidence[], requirementId: string, capabilityId: string): readonly Evidence[] {
  return evidence.filter(item => item.requirementIds.includes(requirementId)
    && item.provenance?.split('|').includes(`capability:${capabilityId}`) === true);
}

function admissible(item: Evidence): boolean {
  return item.valid === true
    && (item.integrity === 'VALID' || item.integrity === 'E')
    && (item.compatibility === 'COMPATIBLE' || item.compatibility === 'E')
    && (item.eligible === 'ELIGIBLE' || item.eligible === 'E')
    && (item.sufficiency === 'COMPLETE' || item.sufficiency === 'NEGATIVE_PROOF_COMPLETE')
    && item.provenance !== undefined;
}

function statusFor(registry: G1Registry, capabilityId: string): Readonly<G1CapabilityStatus> | undefined {
  return registry.records.get(capabilityId);
}

function assessCapability(request: G1SpecialistRequest, requirementId: string, capabilityId: string): G1CapabilityAssessment {
  const status = statusFor(request.registry, capabilityId);
  const evidence = explicitCapabilityEvidence(request.evidence, requirementId, capabilityId);
  const refs = evidence.map(item => item.id).sort();
  if (!G1_CAPABILITY_INDEX.has(capabilityId)) return { requirementId, capabilityId, assessment: 'U', evidenceRefs: refs, reasonCodes: ['UNKNOWN_DOMAIN'], limitations: ['Capability is not present in the approved G1 catalog'] };
  if (!status || status.qualification !== 'QUALIFIED') return { requirementId, capabilityId, assessment: 'U', evidenceRefs: refs, reasonCodes: ['CAPABILITY_NOT_QUALIFIED'], limitations: ['Qualification is not established for this capability'] };
  if (status.enablement !== 'ENABLED') return { requirementId, capabilityId, assessment: 'U', evidenceRefs: refs, reasonCodes: ['DOMAIN_NOT_ENABLED'], limitations: ['Capability is disabled in the registry snapshot'] };
  if (status.availability !== 'AVAILABLE') return { requirementId, capabilityId, assessment: 'U', evidenceRefs: refs, reasonCodes: ['CAPABILITY_UNAVAILABLE'], limitations: ['Capability is unavailable in the registry snapshot'] };
  if (evidence.some(item => item.contradiction !== undefined)) return { requirementId, capabilityId, assessment: 'C', evidenceRefs: refs, reasonCodes: ['CONTRADICTION_CONFIRMED'], limitations: ['Contradictory evidence prevents deterministic coverage'] };
  if (evidence.some(admissible) && validateG1Evidence(G1_CAPABILITY_INDEX.get(capabilityId)!.domainId, capabilityId, evidence).valid) return { requirementId, capabilityId, assessment: 'S', evidenceRefs: refs, reasonCodes: ['EVIDENCE_ADMISSIBLE'], limitations: [] };
  return { requirementId, capabilityId, assessment: 'U', evidenceRefs: refs, reasonCodes: ['INSUFFICIENT_EVIDENCE'], limitations: ['No admissible evidence explicitly linked to the capability'] };
}

function createSpecialist(domainId: G1DomainId, specialistId: string): DomainSpecialist {
  return Object.freeze({
    specialistId,
    specialistVersion: 'g1.0.1',
    domainId,
    assess(request: G1SpecialistRequest): G1SpecialistResult {
      const manifest = G1_MANIFESTS.find(item => item.domainId === domainId)!;
      const own = request.intake.filter(item => item.capabilityIds.some(capabilityId => G1_CAPABILITY_INDEX.get(capabilityId)?.domainId === domainId));
      const assessments = own.flatMap(item => item.capabilityIds.filter(capabilityId => G1_CAPABILITY_INDEX.get(capabilityId)?.domainId === domainId).map(capabilityId => assessCapability(request, item.requirementId, capabilityId)));
      const evidenceRefs = [...new Set(assessments.flatMap(item => item.evidenceRefs))].sort();
      const abstentions = assessments.filter(item => item.assessment === 'U' || item.assessment === 'C').map(item => `${item.requirementId}:${item.capabilityId}`).sort();
      const statuses = own.flatMap(item => item.capabilityIds.map(capabilityId => statusFor(request.registry, capabilityId)).filter((status): status is Readonly<G1CapabilityStatus> => status !== undefined));
      const states = [...new Set(statuses.map(status => status.qualification))];
      const qualificationState: G1Qualification = states.includes('QUALIFIED') ? 'QUALIFIED' : states.includes('EXPERIMENTAL') ? 'EXPERIMENTAL' : 'PLANNED';
      const dataset = G1_QUALIFICATION_DATASETS.find(item => item.domainId === domainId);
      const domainRuleRefs = dataset?.cases.filter(item => own.some(requirement => requirement.capabilityIds.includes(item.capabilityId))).map(item => item.caseId) ?? [];
      const technicalValidatorRefs = own.flatMap(item => item.capabilityIds.filter(capabilityId => G1_CAPABILITY_INDEX.get(capabilityId)?.domainId === domainId).map(capabilityId => `validator:${capabilityId}`));
      return Object.freeze({ specialistId, specialistVersion: 'g1.0.1', domainId, capabilityAssessments: Object.freeze(assessments), evidenceRefs: Object.freeze(evidenceRefs), dependencies: Object.freeze([]), knowledgeBaseRefs: Object.freeze(dataset === undefined ? [] : [dataset.datasetId]), domainRuleRefs: Object.freeze(domainRuleRefs), technicalValidatorRefs: Object.freeze([...new Set(technicalValidatorRefs)].sort()), qualificationState, enablement: statuses.some(status => status.enablement === 'ENABLED') ? 'ENABLED' : 'DISABLED', availability: statuses.some(status => status.availability === 'AVAILABLE') ? 'AVAILABLE' : 'UNAVAILABLE', limitations: Object.freeze(manifest.limitations), abstentions: Object.freeze(abstentions) });
    },
  });
}

export const G1_SPECIALISTS: ReadonlyMap<G1DomainId, DomainSpecialist> = new Map([
  ['java', createSpecialist('java', 'g1-java')],
  ['angular', createSpecialist('angular', 'g1-angular')],
  ['mainframe', createSpecialist('mainframe', 'g1-mainframe')],
  ['product-owner', createSpecialist('product-owner', 'g1-product-owner')],
  ['project-management', createSpecialist('project-management', 'g1-project-management')],
  ['ux', createSpecialist('ux', 'g1-ux')],
  ['qa', createSpecialist('qa', 'g1-qa')],
]);
