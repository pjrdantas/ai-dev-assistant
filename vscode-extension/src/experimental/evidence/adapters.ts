import { createHash } from 'node:crypto';
import { canonicalize, freezeDeep } from '../decision-core/canonical.js';
import type { DecisionInput, Evidence, RegistrySnapshot } from '../decision-core/types.js';
import { evaluateDecision } from '../decision-core/engine.js';

export type EvidenceSourceKind = 'LOCAL_MEMORY' | 'WORKSPACE_ARTIFACT' | 'SOURCE_CODE' | 'TECHNICAL_EVIDENCE' | 'TEST_EXECUTION' | 'DOCUMENTATION' | 'HUMAN_REVIEW';
const SOURCE_KINDS: readonly EvidenceSourceKind[] = ['LOCAL_MEMORY', 'WORKSPACE_ARTIFACT', 'SOURCE_CODE', 'TECHNICAL_EVIDENCE', 'TEST_EXECUTION', 'DOCUMENTATION', 'HUMAN_REVIEW'];
const DEFAULT_POLICY = 'r8-09-c.0.2';
const DEFAULT_AS_OF = '2026-11-19T12:00:00Z';
const cmp = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
const nonempty = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;
const object = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x) && [Object.prototype, null].includes(Object.getPrototypeOf(x));
const instant = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(x) && Number.isFinite(Date.parse(x));
const eq = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
const sortedUnique = (a: readonly string[]): string[] => [...new Set(a)].sort(cmp);
const purposeValid = (x: unknown): boolean => x === 'INFORMATIONAL' || x === 'EXECUTION' || x === 'REVIEW';

// Boundary accepts JSON values only. Digest binds source-declared expected content;
// computing a digest is NOT independent proof that the source's assertion is true.
function jsonValue(value: unknown, ancestors = new Set<object>()): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || ancestors.has(value)) return false;
  if (!Array.isArray(value) && !object(value)) return false;
  ancestors.add(value);
  const valid = Array.isArray(value) ? Array.from(value).every(x => jsonValue(x, ancestors)) : Object.values(value).every(x => jsonValue(x, ancestors));
  ancestors.delete(value);
  return valid;
}
function key(value: unknown): string { return JSON.stringify(canonicalize(value)); }
function digest(value: unknown): string { return 'sha256:' + createHash('sha256').update(key(value), 'utf8').digest('hex'); }

export interface EvidenceProvenance { readonly adapterId: string; readonly sourceKind: EvidenceSourceKind; readonly workspaceId: string; readonly origin: 'SYNTHETIC' | 'FIXTURE'; readonly purpose: 'INFORMATIONAL' | 'EXECUTION' | 'REVIEW'; readonly observedAt: string; readonly validUntil?: string; readonly policyVersion: string; readonly contentFingerprint: string; readonly operational: false; }
export interface EvidenceRequirementLink { readonly evidenceId: string; readonly requirementId: string; readonly relation: 'EXPLICIT' | 'DERIVED'; readonly justification?: string; }
export interface EvidenceAssessment { readonly evidenceId: string; readonly admissible: boolean; readonly quality: 'TEXTUAL_ONLY' | 'INSUFFICIENT' | 'SYNTHETIC_CHECKED'; readonly reasons: readonly string[]; }
export interface NegativeEvidenceProof { readonly evidenceId: string; readonly requirementId: string; readonly searchCompleteness: 'COMPLETE' | 'INCOMPLETE' | 'UNKNOWN'; readonly sufficient: boolean; readonly authorizedSources?: readonly string[]; readonly searchedSources?: readonly string[]; readonly scope?: string; readonly asOf?: string; readonly policyVersion?: string; readonly absenceCriterion?: string; }
export interface ContradictionAssessment { readonly evidenceId: string; readonly requirementId: string; readonly scope: 'LOCAL' | 'GLOBAL'; readonly confirmed: boolean; readonly asOf?: string; readonly policyVersion?: string; readonly rationale?: string; }
export interface SyntheticEvidenceRecord { readonly evidence: Evidence; readonly content: unknown; readonly provenance: Omit<EvidenceProvenance, 'contentFingerprint'> & { readonly contentFingerprint?: string }; readonly links: readonly EvidenceRequirementLink[]; readonly negativeProof?: NegativeEvidenceProof; readonly contradiction?: ContradictionAssessment; }
export interface AuthorizedSearchPlan { readonly requirementId: string; readonly sourceIds: readonly string[]; readonly scope: string; readonly absenceCriterion: string; }
export interface PolicySnapshot { readonly policyVersion: string; readonly asOf: string; readonly allowedSources: readonly EvidenceSourceKind[]; readonly deterministicOnly: true; readonly negativeSearchPlans?: readonly AuthorizedSearchPlan[]; }
export type SpecialistRegistrySnapshot = RegistrySnapshot;
export interface EvidenceAdapterRequest { readonly workspaceId: string; readonly asOf: string; readonly policyVersion: string; readonly requirementIds: readonly string[]; readonly purpose?: string; readonly policy?: PolicySnapshot; readonly registry?: SpecialistRegistrySnapshot; }
export interface ExperimentalEvidenceAdapter { readonly adapterId: string; readonly sourceKind: EvidenceSourceKind; collect(request: EvidenceAdapterRequest): readonly SyntheticEvidenceRecord[]; }
export interface SyntheticSemanticPremise { readonly evidenceId: string; readonly requirementIds: readonly string[]; readonly content: string; readonly contentFingerprint: string; readonly provenance: EvidenceProvenance; readonly links: readonly EvidenceRequirementLink[]; }
export interface EvidenceSnapshot { readonly snapshotId: string; readonly workspaceId: string; readonly asOf: string; readonly policyVersion: string; readonly operational: false; readonly policy: PolicySnapshot; readonly registry: SpecialistRegistrySnapshot | null; readonly evidence: readonly Evidence[]; readonly provenance: readonly EvidenceProvenance[]; readonly links: readonly EvidenceRequirementLink[]; readonly assessments: readonly EvidenceAssessment[]; readonly negativeProofs: readonly NegativeEvidenceProof[]; readonly contradictions: readonly ContradictionAssessment[]; readonly semanticPremises: readonly SyntheticSemanticPremise[]; readonly rejectedForeignCount: number; readonly rejectedMalformedCount: number; }

export class SyntheticEvidenceAdapter implements ExperimentalEvidenceAdapter {
  readonly sourceKind: EvidenceSourceKind;
  readonly adapterId: string;
  private readonly records: readonly SyntheticEvidenceRecord[];
  constructor(adapterId: string, sourceKind: EvidenceSourceKind, records: readonly SyntheticEvidenceRecord[]) { this.adapterId = adapterId; this.sourceKind = sourceKind; this.records = freezeDeep(structuredClone(records)); }
  collect(request: EvidenceAdapterRequest): readonly SyntheticEvidenceRecord[] { const wanted = new Set(request.requirementIds); return this.records.filter(record => object(record) && object(record.evidence) && record.evidence.workspaceId === request.workspaceId && Array.isArray(record.evidence.requirementIds) && record.evidence.requirementIds.some(id => wanted.has(id))); }
}

export class InMemoryEvidenceAdapterRegistry {
  private readonly adapters = new Map<string, ExperimentalEvidenceAdapter>();
  register(adapter: ExperimentalEvidenceAdapter): this {
    if (!nonempty(adapter.adapterId) || !SOURCE_KINDS.includes(adapter.sourceKind) || typeof adapter.collect !== 'function') throw new TypeError('Invalid synthetic adapter');
    if (this.adapters.has(adapter.adapterId)) throw new Error(`duplicate adapter: ${adapter.adapterId}`);
    this.adapters.set(adapter.adapterId, adapter); return this;
  }
  collect(request: EvidenceAdapterRequest): readonly SyntheticEvidenceRecord[] {
    const allowed = request.policy?.allowedSources ?? SOURCE_KINDS;
    return [...this.adapters.values()].sort((a, b) => cmp(a.adapterId, b.adapterId)).filter(a => allowed.includes(a.sourceKind)).flatMap(adapter => {
      const records = adapter.collect(freezeDeep(structuredClone(request)));
      if (!Array.isArray(records)) throw new TypeError('Invalid synthetic adapter output');
      return records.filter(record => object(record) && object(record.provenance) && record.provenance.adapterId === adapter.adapterId && record.provenance.sourceKind === adapter.sourceKind);
    });
  }
}

function policyFor(request: EvidenceAdapterRequest): PolicySnapshot {
  const provided = request.policy;
  if (provided && (provided.policyVersion !== request.policyVersion || provided.asOf !== request.asOf || provided.deterministicOnly !== true || !Array.isArray(provided.allowedSources) || provided.allowedSources.some(x => !SOURCE_KINDS.includes(x)))) throw new TypeError('Invalid experimental policy snapshot');
  const plans = provided?.negativeSearchPlans;
  if(plans!==undefined && (!Array.isArray(plans) || plans.some(p=>!object(p)||!nonempty(p.requirementId)||!nonempty(p.scope)||!nonempty(p.absenceCriterion)||!Array.isArray(p.sourceIds)||!p.sourceIds.length||!p.sourceIds.every(nonempty)||new Set(p.sourceIds).size!==p.sourceIds.length)||new Set(plans.map(p=>p.requirementId)).size!==plans.length)) throw new TypeError('Invalid authorized negative search plan');
  return { policyVersion: request.policyVersion, asOf: request.asOf, allowedSources: [...new Set(provided?.allowedSources ?? SOURCE_KINDS)].sort(cmp), deterministicOnly: true, ...(plans!==undefined?{negativeSearchPlans:plans.map(p=>({requirementId:p.requirementId,scope:p.scope,absenceCriterion:p.absenceCriterion,sourceIds:sortedUnique(p.sourceIds)})).sort((a,b)=>cmp(a.requirementId,b.requirementId))}:{}) };
}
function registryFor(request: EvidenceAdapterRequest): SpecialistRegistrySnapshot | null {
  const r = request.registry;
  if (!r) return null;
  if (!nonempty(r.version) || !Array.isArray(r.specialists) || r.specialists.some(s => !object(s) || !nonempty(s.id) || !nonempty(s.domainId) || ![s.qualification,s.enablement,s.availability,s.compatibility].every(x => x === 'E' || x === 'I' || x === 'U')) || new Set(r.specialists.map(s => s.id)).size !== r.specialists.length) throw new TypeError('Invalid specialist registry snapshot');
  return { version:r.version, specialists:[...structuredClone(r.specialists)].sort((a,b)=>cmp(a.id,b.id)) };
}
function proofValid(record: SyntheticEvidenceRecord, request: EvidenceAdapterRequest, ids: readonly string[], policy: PolicySnapshot): boolean {
  const p = record.negativeProof;
  const plan=policy.negativeSearchPlans?.find(x=>x.requirementId===ids[0]);
  return !!p && !!plan && object(p) && ids.length === 1 && p.evidenceId === record.evidence.id && p.requirementId === ids[0] && p.searchCompleteness === 'COMPLETE' && p.sufficient === true && Array.isArray(p.authorizedSources) && p.authorizedSources.length > 0 && p.authorizedSources.every(nonempty) && Array.isArray(p.searchedSources) && p.searchedSources.every(nonempty) && eq(sortedUnique(p.authorizedSources), plan.sourceIds) && eq(sortedUnique(p.searchedSources), plan.sourceIds) && p.scope===plan.scope && p.absenceCriterion===plan.absenceCriterion && p.asOf === request.asOf && p.policyVersion === request.policyVersion;
}
function contradictionValid(record: SyntheticEvidenceRecord, request: EvidenceAdapterRequest, ids: readonly string[]): boolean {
  const c = record.contradiction;
  return !!c && object(c) && ids.length === 1 && c.evidenceId === record.evidence.id && c.requirementId === ids[0] && c.confirmed === true && (c.scope === 'LOCAL' || c.scope === 'GLOBAL') && c.asOf === request.asOf && c.policyVersion === request.policyVersion && nonempty(c.rationale) && record.evidence.contradiction === (c.scope === 'GLOBAL' ? 'CONFIRMED_GLOBAL' : 'CONFIRMED_LOCAL');
}
function check(record: SyntheticEvidenceRecord, request: EvidenceAdapterRequest, policy: PolicySnapshot): { assessment: EvidenceAssessment; projection?: Evidence; provenance?: EvidenceProvenance; links: EvidenceRequirementLink[]; semanticPremise?: SyntheticSemanticPremise } {
  const e = record.evidence; const p = record.provenance; const reasons: string[] = ['NON_OPERATIONAL_FIXTURE'];
  const wanted = new Set(request.requirementIds);
  const ids = Array.isArray(e.requirementIds) && e.requirementIds.every(nonempty) ? sortedUnique(e.requirementIds) : [];
  const links = Array.isArray(record.links) ? record.links.filter(l => object(l) && l.evidenceId === e.id && nonempty(l.requirementId) && l.relation === 'EXPLICIT') : [];
  const normalizedLinks = [...new Map(links.map(l => [key(l),l])).values()].sort((a,b)=>cmp(key(a),key(b)));
  const linkedIds = sortedUnique(links.map(l=>l.requirementId));
  const linkOK = Array.isArray(record.links) && links.length === record.links.length && ids.length > 0 && eq(ids,linkedIds) && ids.every(id=>wanted.has(id)) && (ids.length===1 || (normalizedLinks.length===ids.length && normalizedLinks.every(l=>nonempty(l.justification)) && new Set(normalizedLinks.map(l=>l.justification)).size===ids.length));
  const provenanceOK = nonempty(p.adapterId) && SOURCE_KINDS.includes(p.sourceKind) && policy.allowedSources.includes(p.sourceKind) && p.workspaceId === request.workspaceId && e.workspaceId === request.workspaceId && (p.origin === 'SYNTHETIC' || p.origin === 'FIXTURE') && p.operational === false && purposeValid(p.purpose) && p.policyVersion === request.policyVersion;
  const integrityOK = jsonValue(record.content) && nonempty(p.contentFingerprint) && p.contentFingerprint === digest(record.content) && (e.payloadFingerprint === undefined || e.payloadFingerprint === p.contentFingerprint) && e.integrity === 'VALID';
  const compatible = e.compatibility === 'COMPATIBLE' && p.policyVersion === request.policyVersion;
  const temporal = instant(p.observedAt) && instant(request.asOf) && Date.parse(p.observedAt) <= Date.parse(request.asOf) && (p.validUntil === undefined || instant(p.validUntil) && Date.parse(p.validUntil) >= Date.parse(request.asOf)) && e.validity === 'VALID';
  // All sources here are simulated. Do not transform a fixture assertion into
  // observed execution; real execution-verification is deliberately unavailable.
  const effectivePurpose = request.purpose ?? 'INFORMATIONAL';
  const eligible = e.eligible === 'ELIGIBLE' && e.valid !== false && e.source !== 'NLI' && ['FROZEN_FIXTURE','TEXTUAL','OBSERVED'].includes(e.source ?? '') && p.purpose === 'INFORMATIONAL' && effectivePurpose === 'INFORMATIONAL' && (e.purpose === undefined || e.purpose === 'INFORMATIONAL');
  const negative = e.sufficiency === 'NEGATIVE_PROOF_COMPLETE' || e.searchCompleteness !== undefined || record.negativeProof !== undefined;
  const contradictory = e.contradiction !== undefined || record.contradiction !== undefined;
  const positive = e.sufficiency === 'COMPLETE' && !negative && !contradictory;
  const negativeOK = negative && !contradictory && e.sufficiency === 'NEGATIVE_PROOF_COMPLETE' && e.searchCompleteness === 'COMPLETE' && proofValid(record,request,ids,policy);
  const contradictionOK = contradictory && !negative && contradictionValid(record,request,ids);
  reasons.push(provenanceOK?'PROVENANCE_COMPLETE':'PROVENANCE_REJECTED',integrityOK?'INTEGRITY_VERIFIED':'INTEGRITY_REJECTED',compatible?'COMPATIBILITY_VERIFIED':'COMPATIBILITY_REJECTED',eligible?'ELIGIBILITY_VERIFIED':'ELIGIBILITY_REJECTED',temporal?'VALIDITY_VERIFIED':'VALIDITY_REJECTED',linkOK?'LINKS_VALIDATED':'LINKS_REJECTED');
  if (negative && !negativeOK) reasons.push('NEGATIVE_PROOF_INCOMPLETE');
  if (contradictory && !contradictionOK) reasons.push('CONTRADICTION_UNCONFIRMED');
  const admissible = provenanceOK && integrityOK && compatible && temporal && eligible && linkOK && (positive || negativeOK || contradictionOK);
  const assessment: EvidenceAssessment = {evidenceId:e.id,admissible,quality:!admissible?'INSUFFICIENT':e.source==='TEXTUAL'||p.sourceKind==='DOCUMENTATION'?'TEXTUAL_ONLY':'SYNTHETIC_CHECKED',reasons:sortedUnique(reasons)};
  // A valid textual pair may be evaluated semantically even if insufficient for
  // deterministic coverage. It must never enter the deterministic projection
  // as sufficient evidence merely because it is a semantic candidate.
  const semanticPremise: SyntheticSemanticPremise | undefined = provenanceOK && integrityOK && compatible && temporal && eligible && linkOK && !negative && !contradictory && (positive || e.sufficiency === 'INCOMPLETE' || e.sufficiency === 'INSUFFICIENT') && nonempty(record.content) ? {evidenceId:e.id,requirementIds:ids,content:record.content,contentFingerprint:p.contentFingerprint!,provenance:{...p,contentFingerprint:p.contentFingerprint!,operational:false},links:normalizedLinks} : undefined;
  if (!admissible) return {assessment,links:[],semanticPremise};
  const provenance: EvidenceProvenance = { ...p, contentFingerprint:p.contentFingerprint!, operational:false };
  const projection: Evidence = { id:e.id, requirementIds:ids, workspaceId:e.workspaceId, source:assessment.quality==='TEXTUAL_ONLY'?'TEXTUAL':'FROZEN_FIXTURE', provenance:`synthetic:${p.adapterId}:${p.sourceKind}`, payloadFingerprint:provenance.contentFingerprint, valid:true, integrity:'VALID', compatibility:'COMPATIBLE', eligible:'ELIGIBLE', validity:'VALID', purpose:'INFORMATIONAL', executionObserved:false, sufficiency:negativeOK?'NEGATIVE_PROOF_COMPLETE':'COMPLETE', ...(negativeOK?{searchCompleteness:'COMPLETE' as const}:{}), ...(contradictionOK?{contradiction:e.contradiction}: {}) };
  return {assessment,projection,provenance,links:normalizedLinks,semanticPremise};
}

export function createEvidenceSnapshot(request: EvidenceAdapterRequest, records: readonly SyntheticEvidenceRecord[]): EvidenceSnapshot {
  if (!nonempty(request.workspaceId) || !instant(request.asOf) || !nonempty(request.policyVersion) || !Array.isArray(request.requirementIds) || !request.requirementIds.every(nonempty) || !Array.isArray(records)) throw new TypeError('Invalid evidence snapshot request');
  const policy=policyFor(request); const registry=registryFor(request);
  const groups=new Map<string,Map<string,SyntheticEvidenceRecord>>(); let rejectedForeignCount=0; let rejectedMalformedCount=0;
  for(const raw of records){
    if(!object(raw)||!object(raw.evidence)||!object(raw.provenance)||!nonempty(raw.evidence.id)){rejectedMalformedCount++;continue;}
    if(raw.evidence.workspaceId!==request.workspaceId){rejectedForeignCount++;continue;}
    if(!jsonValue(raw.content)){rejectedMalformedCount++;continue;}
    // Copy first: freezeDeep must not freeze caller-owned nested objects.
    const r=structuredClone(raw) as unknown as SyntheticEvidenceRecord; const normalized={...r,evidence:{...r.evidence,requirementIds:Array.isArray(r.evidence.requirementIds)&&r.evidence.requirementIds.every(nonempty)?sortedUnique(r.evidence.requirementIds):r.evidence.requirementIds},links:Array.isArray(r.links)?r.links.slice().sort((a,b)=>cmp(key(a),key(b))):r.links};
    const proof=normalized.negativeProof; const stableRecord=proof&&object(proof)?{...normalized,negativeProof:{...proof,...(Array.isArray(proof.authorizedSources)&&proof.authorizedSources.every(nonempty)?{authorizedSources:sortedUnique(proof.authorizedSources)}:{}),...(Array.isArray(proof.searchedSources)&&proof.searchedSources.every(nonempty)?{searchedSources:sortedUnique(proof.searchedSources)}:{})}}:normalized;
    const k=key(stableRecord); const bucket=groups.get(r.evidence.id)??new Map(); bucket.set(k,stableRecord); groups.set(r.evidence.id,bucket);
  }
  const evidence:Evidence[]=[];const provenance:EvidenceProvenance[]=[];const links:EvidenceRequirementLink[]=[];const assessments:EvidenceAssessment[]=[];const negativeProofs:NegativeEvidenceProof[]=[];const contradictions:ContradictionAssessment[]=[];const semanticPremises:SyntheticSemanticPremise[]=[];
  for(const [id,bucket] of [...groups.entries()].sort(([a],[b])=>cmp(a,b))){
    if(bucket.size!==1){assessments.push({evidenceId:id,admissible:false,quality:'INSUFFICIENT',reasons:['CONFLICTING_EVIDENCE_ID','NON_OPERATIONAL_FIXTURE']});continue;}
    const r=[...bucket.values()][0]!;const checked=check(r,request,policy);assessments.push(checked.assessment); if(checked.semanticPremise)semanticPremises.push(checked.semanticPremise);
    if(!checked.projection||!checked.provenance)continue;
    evidence.push(checked.projection);provenance.push(checked.provenance);links.push(...checked.links);
    if(r.negativeProof)negativeProofs.push(r.negativeProof);if(r.contradiction)contradictions.push(r.contradiction);
  }
  const snapshotBody={workspaceId:request.workspaceId,asOf:request.asOf,policyVersion:request.policyVersion,operational:false as const,policy,registry,evidence,provenance,links,assessments,negativeProofs,contradictions,semanticPremises,rejectedForeignCount,rejectedMalformedCount};
  return freezeDeep({snapshotId:digest(snapshotBody),...snapshotBody});
}

export function evaluateWithEvidenceAdapters(input: DecisionInput, registry: InMemoryEvidenceAdapterRegistry, policy?: PolicySnapshot): { readonly snapshot: EvidenceSnapshot; readonly decision: ReturnType<typeof evaluateDecision> } {
  // Validate authorization before collecting from any adapter. This facade owns
  // the evidence snapshot: callers must not mix unvalidated raw evidence.
  const fallbackRequest:EvidenceAdapterRequest={workspaceId:'INVALID',asOf:DEFAULT_AS_OF,policyVersion:DEFAULT_POLICY,requirementIds:[]};
  try{
  const preflight=evaluateDecision(input);
  if(preflight.status==='INVALID')return Object.freeze({snapshot:createEvidenceSnapshot(fallbackRequest,[]),decision:preflight});
  const request:EvidenceAdapterRequest={workspaceId:input.context.workspaceId,asOf:input.context.asOf,policyVersion:input.context.policyVersion??DEFAULT_POLICY,requirementIds:input.requirements.map(r=>r.id),purpose:input.context.purpose,policy,registry:input.registry};
    if(input.evidence.length!==0 || input.snapshotRefs!==undefined)throw new TypeError('Raw evidence or caller-supplied refs are not allowed at adapter boundary');
    const normalized=freezeDeep(structuredClone({...request,policy:policyFor(request),registry:registryFor(request)??undefined}));
    const snapshot=createEvidenceSnapshot(normalized,registry.collect(normalized));
    const routing=input.context.originalRequest?.trim()?input.routing?.map(r=>({...r,classificationBasis:r.classificationBasis??'UNKNOWN' as const})):input.routing;
    const decision=evaluateDecision({...input,routing,evidence:snapshot.evidence,registry:snapshot.registry??undefined,snapshotRefs:{evidenceSnapshotId:snapshot.snapshotId,policySnapshotId:digest(snapshot.policy),...(snapshot.registry?{specialistRegistrySnapshotId:digest(snapshot.registry)}:{})}});
    return Object.freeze({snapshot,decision});
  }catch{
    // Fail closed on malformed boundary input/adapter output, without exposing it.
    return Object.freeze({snapshot:createEvidenceSnapshot(fallbackRequest,[]),decision:evaluateDecision(null as unknown as DecisionInput)});
  }
}

export function syntheticRecord(adapterId:string,sourceKind:EvidenceSourceKind,evidence:Evidence,content:unknown,requestPurpose:EvidenceProvenance['purpose']='INFORMATIONAL',metadata:Partial<Pick<EvidenceProvenance,'observedAt'|'validUntil'|'policyVersion'>>={}):SyntheticEvidenceRecord {
  if(!jsonValue(content))throw new TypeError('Synthetic content must be a JSON value');
  return {evidence,content,provenance:{adapterId,sourceKind,workspaceId:evidence.workspaceId,origin:'SYNTHETIC',purpose:requestPurpose,observedAt:metadata.observedAt??DEFAULT_AS_OF,validUntil:metadata.validUntil,policyVersion:metadata.policyVersion??DEFAULT_POLICY,contentFingerprint:digest(content),operational:false},links:evidence.requirementIds.map(requirementId=>({evidenceId:evidence.id,requirementId,relation:'EXPLICIT'}))};
}
