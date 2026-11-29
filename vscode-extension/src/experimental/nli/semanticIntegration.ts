import { createHash } from 'node:crypto';
import { evaluateDecision } from '../decision-core/engine.js';
import { canonicalize, freezeDeep } from '../decision-core/canonical.js';
import type { DecisionInput, DecisionResult, SemanticAssessment } from '../decision-core/types.js';
import { evaluateWithEvidenceAdapters, type EvidenceSnapshot, type PolicySnapshot, type InMemoryEvidenceAdapterRegistry } from '../evidence/adapters.js';
import type { InferenceRequest } from './contracts.js';
import type { SimulatedInferencePort, SyntheticInferenceResult } from './syntheticNliAdapter.js';

export type SemanticOutcomeStatus = 'AVAILABLE' | 'ABSTAINED' | 'REJECTED';
export type SemanticFailureReason = 'NLI_UNAVAILABLE' | 'NLI_TIMEOUT' | 'NLI_CANCELLED' | 'NLI_EXCEPTION' | 'NLI_MALFORMED' | 'NLI_PROVENANCE_REJECTED' | 'NLI_VERSION_REJECTED' | 'NLI_LOW_CONFIDENCE' | 'NLI_NO_ADMISSIBLE_PAIR';
export interface SemanticSnapshotAssessment extends SemanticAssessment {
  readonly status: SemanticOutcomeStatus;
  readonly evidenceId?: string;
  readonly contentFingerprint?: string;
  readonly requestId?: string;
  readonly premise?: string;
  readonly hypothesis?: string;
  readonly adapterName: string;
  readonly adapterVersion: string;
  readonly reasonCodes: readonly SemanticFailureReason[];
}
export interface SemanticInferenceSnapshot {
  readonly snapshotId: string;
  readonly workspaceId: string;
  readonly asOf: string;
  readonly policyVersion: string;
  readonly evidenceSnapshotId: string;
  readonly deterministicDecisionId: string;
  readonly policySnapshotId?: string;
  readonly registrySnapshotId?: string;
  readonly operational: false;
  readonly adapter: { readonly name: string; readonly version: string };
  readonly assessments: readonly SemanticSnapshotAssessment[];
}
export interface SimulatedNliEvaluation { readonly snapshot: SemanticInferenceSnapshot; readonly evidenceSnapshot: EvidenceSnapshot; readonly decision: DecisionResult; }
export interface SimulatedNliEvaluationOptions { readonly signal?: AbortSignal; readonly policy?: PolicySnapshot; }
const cmp = (a:string,b:string) => a<b?-1:a>b?1:0;
const hash = (value: unknown): string => `sha256:${createHash('sha256').update(JSON.stringify(canonicalize(value)), 'utf8').digest('hex')}`;
const nonempty = (x:unknown):x is string => typeof x==='string' && x.trim().length>0;
const unitScore = (x:unknown) => x===undefined || typeof x==='number' && Number.isFinite(x) && x>=0 && x<=1;
const labelValid = (x:unknown) => ['ENTAILMENT','CONTRADICTION','NEUTRAL','UNAVAILABLE'].includes(x as string);
const sameProvenance = (a:unknown,b:InferenceRequest['provenance']) => {
  if(!a || typeof a!=='object'||Array.isArray(a))return false;
  const v=a as Record<string,unknown>;
  return Object.keys(v).length===5 && v.caseId===b.caseId&&v.dataset===b.dataset&&v.language===b.language&&v.domain===b.domain&&v.evidenceSource===b.evidenceSource;
};

/** Own the synthetic source-to-decision boundary. No raw premise/semantic override,
 * no real model or calibrated threshold. Each admissible textual pair is evaluated
 * once; incomplete pairs can support semantics but not deterministic coverage. */
export async function evaluateWithSyntheticNli(input: DecisionInput, registry: InMemoryEvidenceAdapterRegistry, adapter: SimulatedInferencePort, options: SimulatedNliEvaluationOptions = {}): Promise<SimulatedNliEvaluation> {
  // Capture caller-owned input before any await. Invalid data never reaches either adapter.
  let owned: DecisionInput;
  try { owned=freezeDeep(structuredClone(input)); } catch { owned=null as unknown as DecisionInput; }
  const allowed=owned && owned.semantic===undefined && owned.snapshotRefs===undefined && adapter?.simulationOnly===true && nonempty(adapter.name) && nonempty(adapter.version) && typeof adapter.infer==='function';
  const collected=evaluateWithEvidenceAdapters(allowed?owned:null as unknown as DecisionInput,registry,options.policy);
  const evidenceSnapshot=collected.snapshot;
  const identity=allowed?{name:adapter.name,version:adapter.version}:{name:'INVALID',version:'INVALID'};
  const refs=collected.decision.trace.snapshotRefs;
  const assessments:SemanticSnapshotAssessment[]=[];
  const projection:SemanticAssessment[]=[];
  function finish(decision?:DecisionResult):SimulatedNliEvaluation {
    const body={workspaceId:evidenceSnapshot.workspaceId,asOf:evidenceSnapshot.asOf,policyVersion:evidenceSnapshot.policyVersion,evidenceSnapshotId:evidenceSnapshot.snapshotId,deterministicDecisionId:collected.decision.decisionId,policySnapshotId:refs?.policySnapshotId,registrySnapshotId:refs?.specialistRegistrySnapshotId,operational:false as const,adapter:identity,assessments};
    const snapshot=freezeDeep({snapshotId:hash(body),...body});
    if(decision || !refs) return Object.freeze({snapshot,evidenceSnapshot,decision:decision??collected.decision});
    const routing=owned.context.originalRequest?.trim()?owned.routing?.map(r=>({...r,classificationBasis:r.classificationBasis??'UNKNOWN' as const})):owned.routing;
    return Object.freeze({snapshot,evidenceSnapshot,decision:evaluateDecision({...owned,routing,evidence:evidenceSnapshot.evidence,registry:evidenceSnapshot.registry??undefined,semantic:projection,snapshotRefs:{...refs,semanticSnapshotId:snapshot.snapshotId}})});
  }
  if(!allowed || collected.decision.status==='INVALID') return finish(collected.decision);
  const signal=options.signal;
  const active=new Set(collected.decision.trace.requirementRefs);
  const selected=new Set(collected.decision.routing.filter(r=>r.selectionEligible).map(r=>r.requirementId));
  const requirements=owned.requirements.filter(r=>active.has(r.id)&&selected.has(r.id)&&r.condition!=='UNKNOWN'&&r.kind!=='COMPOSITE'&&nonempty(r.text)).sort((a,b)=>cmp(a.id,b.id));
  for(const requirement of requirements) {
    const candidates=evidenceSnapshot.semanticPremises.filter(p=>p.requirementIds.includes(requirement.id)).sort((a,b)=>cmp(a.evidenceId,b.evidenceId));
    const common={requirementId:requirement.id,adapterName:identity.name,adapterVersion:identity.version,confirmed:false as const};
    if(candidates.length===0){
      const a={...common,label:'UNAVAILABLE' as const,status:'ABSTAINED' as const,reasonCodes:['NLI_NO_ADMISSIBLE_PAIR' as const]};
      assessments.push(a);projection.push({requirementId:requirement.id,label:'UNAVAILABLE',confirmed:false,provenance:hash({snapshot:evidenceSnapshot.snapshotId,requirementId:requirement.id,reason:'NO_PAIR'})});continue;
    }
    for(const candidate of candidates) {
      const pair={...common,evidenceId:candidate.evidenceId,contentFingerprint:candidate.contentFingerprint,premise:candidate.content,hypothesis:requirement.text!};
      const requestId=hash({pair,workspace:evidenceSnapshot.workspaceId,evidenceSnapshotId:evidenceSnapshot.snapshotId,deterministicDecisionId:collected.decision.decisionId,policySnapshotId:refs?.policySnapshotId,registrySnapshotId:refs?.specialistRegistrySnapshotId,asOf:evidenceSnapshot.asOf});
      const request:InferenceRequest=freezeDeep({requirementId:requirement.id,requirement:pair.hypothesis,evidence:pair.premise,context:requestId,provenance:{caseId:requestId,dataset:'r8-02-b',language:'en',domain:'synthetic',evidenceSource:'frozen-fixture'}});
      const abstain=(reason:SemanticFailureReason, rejected=false,low=false) => {
        assessments.push({...pair,requestId,status:rejected?'REJECTED':'ABSTAINED',label:'UNAVAILABLE',confidenceClass:low?'LOW':'UNKNOWN',reasonCodes:[reason]});
        // Preserve canonical core reason codes; detailed boundary reasons stay on the snapshot.
        projection.push({requirementId:requirement.id,label:'UNAVAILABLE',confirmed:false,...(rejected?{}:{provenance:requestId}),...(low?{confidenceClass:'LOW' as const}:{})});
      };
      if(signal?.aborted){abstain('NLI_CANCELLED');continue;}
      let result:SyntheticInferenceResult;
      try { result=await adapter.infer(request,signal); } catch { abstain(signal?.aborted?'NLI_CANCELLED':'NLI_EXCEPTION');continue; }
      if(signal?.aborted){abstain('NLI_CANCELLED');continue;}
      if(!result || typeof result!=='object'||Array.isArray(result)||!labelValid(result.label)||!unitScore(result.confidence)||!unitScore(result.scoreMargin)||typeof result.latencyMs!=='number'||!Number.isFinite(result.latencyMs)||result.latencyMs<0|| (result.confidenceClass!==undefined&&!['LOW','ADEQUATE','UNKNOWN'].includes(result.confidenceClass))){abstain('NLI_MALFORMED',true);continue;}
      if(!sameProvenance(result.provenance,request.provenance)||result.binding!==requestId){abstain('NLI_PROVENANCE_REJECTED',true);continue;}
      if(result.adapter?.name!==identity.name||result.adapter?.version!==identity.version){abstain('NLI_VERSION_REJECTED',true);continue;}
      if(result.label==='UNAVAILABLE'){abstain(result.failure==='TIMEOUT'?'NLI_TIMEOUT':result.failure==='CANCELLED'?'NLI_CANCELLED':'NLI_UNAVAILABLE');continue;}
      if(result.failure!==undefined){abstain('NLI_MALFORMED',true);continue;}
      // The test double supplies an explicit class. Numeric scores are descriptive only.
      if(result.confidenceClass!=='ADEQUATE'){abstain('NLI_LOW_CONFIDENCE',false,true);continue;}
      const semantic:SemanticAssessment={requirementId:requirement.id,label:result.label,provenance:requestId,confirmed:false,confidence:result.confidence,confidenceClass:result.confidenceClass};
      projection.push(semantic);assessments.push({...pair,...semantic,requestId,status:'AVAILABLE',reasonCodes:[]});
    }
  }
  return finish();
}
