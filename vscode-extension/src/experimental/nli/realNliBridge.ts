import { createHash } from 'node:crypto';
import { evaluateDecision } from '../decision-core/engine.js';
import { canonicalize, freezeDeep } from '../decision-core/canonical.js';
import type { DecisionInput, DecisionResult, SemanticAssessment } from '../decision-core/types.js';
import { evaluateWithEvidenceAdapters, type EvidenceSnapshot, type InMemoryEvidenceAdapterRegistry, type PolicySnapshot } from '../evidence/adapters.js';
import type { InferenceRequest, InferenceResult, NliDatasetId } from './contracts.js';

export interface PilotProvenance {
  readonly caseId: string;
  readonly dataset: NliDatasetId;
  readonly datasetVersion: string;
  readonly language: 'pt-BR' | 'en';
  readonly domain: string;
  readonly evidenceSource: 'new-synthetic-pilot';
}

export interface RealNliInferencePort {
  readonly name: string;
  readonly version?: string;
  infer(request: InferenceRequest, signal?: AbortSignal): Promise<InferenceResult>;
}

export interface RealNliBridgeOptions {
  readonly policy?: PolicySnapshot;
  readonly provenance: Readonly<Record<string, PilotProvenance>>;
  readonly signal?: AbortSignal;
  /** Whole-call budget, including initialization. Does not prove worker termination. */
  readonly callTimeoutMs?: number;
}

export interface RealNliAssessment extends SemanticAssessment {
  readonly status: 'AVAILABLE' | 'ABSTAINED' | 'REJECTED';
  readonly evidenceId?: string;
  readonly requestId?: string;
  readonly premise?: string;
  readonly hypothesis?: string;
  readonly scoreMargin?: number;
  readonly model: { readonly name: string; readonly version: string };
  readonly contentFingerprint?: string;
  readonly modelIdentityStatus?: 'EXPECTED_NOT_ATTESTED';
  readonly latencyMs?: number;
  readonly pilotProvenance?: PilotProvenance;
  readonly confidenceClass: 'UNKNOWN';
  readonly binding: 'LOCAL_CORRELATION_ONLY' | 'NOT_ESTABLISHED';
  readonly reasonCodes: readonly string[];
}

export interface RealNliSnapshot {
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
  readonly assessments: readonly RealNliAssessment[];
}

export interface RealNliBridgeEvaluation {
  readonly snapshot: RealNliSnapshot;
  readonly evidenceSnapshot: EvidenceSnapshot;
  readonly decision: DecisionResult;
}

const hash = (value: unknown): string => `sha256:${createHash('sha256').update(JSON.stringify(canonicalize(value)), 'utf8').digest('hex')}`;
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const cmp = (a:string,b:string) => a<b?-1:a>b?1:0;
const unitScore = (v:unknown) => v===undefined || typeof v==='number' && Number.isFinite(v) && v>=0 && v<=1;
const modelIdentity = { name: 'MoritzLaurer/multilingual-MiniLMv2-L6-mnli-xnli', version: '0a71e92a985b6e1ad1828cf67ce9c459639c1dca' } as const;
export const sameTransportProvenance = (actual: unknown, expected: InferenceRequest['provenance']): boolean => {
  if (!actual || typeof actual !== 'object' || Array.isArray(actual)) return false;
  const value = actual as Record<string, unknown>;
  return Object.keys(value).length === 5 && value.caseId === expected.caseId && value.dataset === expected.dataset && value.language === expected.language && value.domain === expected.domain && value.evidenceSource === expected.evidenceSource;
};

/** Bounded caller wait, NOT evidence that a real worker has exited. */
export async function boundedInfer(adapter: RealNliInferencePort, request: InferenceRequest, budget: number, signal?: AbortSignal): Promise<InferenceResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (()=>void) | undefined;
  try {
    const stop = new Promise<never>((_,reject)=>{
      onAbort=()=>{controller.abort();reject(new Error('NLI_CANCELLED'));};
      if(signal?.aborted){onAbort();return;}
      signal?.addEventListener('abort',onAbort,{once:true});
      timer=setTimeout(()=>{controller.abort();reject(new Error('NLI_TIMEOUT'));},budget);
    });
    return await Promise.race([stop,Promise.resolve().then(()=>{if(controller.signal.aborted)throw new Error('NLI_CANCELLED');return adapter.infer(request,controller.signal);})]);
  } finally { if(timer!==undefined)clearTimeout(timer);if(onAbort)signal?.removeEventListener('abort',onAbort); }
}

/** Real-adapter bridge. It never authenticates provenance; the binding is local correlation only. */
export async function evaluateWithRealNliBridge(input: DecisionInput, registry: InMemoryEvidenceAdapterRegistry, adapter: RealNliInferencePort, options: RealNliBridgeOptions): Promise<RealNliBridgeEvaluation> {
  let owned: DecisionInput;
  try { owned = freezeDeep(structuredClone(input)); } catch { owned = null as unknown as DecisionInput; }
  let provenance: Readonly<Record<string, PilotProvenance>> = {};
  try { provenance=freezeDeep(structuredClone(options?.provenance ?? {})); } catch { owned=null as unknown as DecisionInput; }
  const budget=options?.callTimeoutMs ?? 245_000;
  const allowed=owned && owned.semantic===undefined && owned.snapshotRefs===undefined && nonempty(adapter?.name) && nonempty(adapter?.version) && typeof adapter?.infer==='function' && Number.isSafeInteger(budget) && budget>0 && budget<=2_147_483_647;
  const collected=evaluateWithEvidenceAdapters(allowed?owned:null as unknown as DecisionInput,registry,options?.policy);
  const identity=allowed?{name:adapter.name,version:adapter.version!}:{name:'INVALID',version:'INVALID'};
  const assessments:RealNliAssessment[]=[];
  const semantic:SemanticAssessment[]=[];
  const refs=collected.decision.trace.snapshotRefs;
  const snapshot=collected.snapshot;
  const signal=options?.signal;
  let stopped=false;
  if(allowed && collected.decision.status!=='INVALID') {
    const active=new Set(collected.decision.trace.requirementRefs);
    const selected=new Set(collected.decision.routing.filter(r=>r.selectionEligible).map(r=>r.requirementId));
    const requirements=owned.requirements.filter(r=>active.has(r.id)&&selected.has(r.id)&&r.condition!=='UNKNOWN'&&r.kind!=='COMPOSITE'&&nonempty(r.text)).sort((a,b)=>cmp(a.id,b.id));
    for(const requirement of requirements) {
      const candidates=snapshot.semanticPremises.filter(p=>p.requirementIds.includes(requirement.id)).sort((a,b)=>cmp(a.evidenceId,b.evidenceId));
      const base={requirementId:requirement.id,model:modelIdentity,modelIdentityStatus:'EXPECTED_NOT_ATTESTED' as const,confidenceClass:'UNKNOWN' as const};
      if(!candidates.length){assessments.push({...base,status:'ABSTAINED',label:'UNAVAILABLE',binding:'NOT_ESTABLISHED',reasonCodes:['NLI_NO_ADMISSIBLE_PAIR']});continue;}
      for(const premise of candidates){
        const pilot=provenance[premise.evidenceId];
        if(!pilot || pilot.dataset!=='ads-013-r1-pilot'||!nonempty(pilot.caseId)||!['1.0.0','1.1.0'].includes(pilot.datasetVersion)||!nonempty(pilot.domain)||pilot.evidenceSource!=='new-synthetic-pilot'||!['pt-BR','en'].includes(pilot.language)){
          assessments.push({...base,evidenceId:premise.evidenceId,status:'REJECTED',label:'UNAVAILABLE',binding:'NOT_ESTABLISHED',reasonCodes:['NLI_PROVENANCE_REJECTED']});continue;
        }
        const pair={...base,evidenceId:premise.evidenceId,contentFingerprint:premise.contentFingerprint,premise:premise.content,hypothesis:requirement.text!,pilotProvenance:pilot};
        const requestId=hash({pair,adapter:identity,workspaceId:snapshot.workspaceId,asOf:snapshot.asOf,policyVersion:snapshot.policyVersion,policySnapshotId:refs?.policySnapshotId,registrySnapshotId:refs?.specialistRegistrySnapshotId,evidenceSnapshotId:snapshot.snapshotId,deterministicDecisionId:collected.decision.decisionId});
        const request:InferenceRequest=freezeDeep({requirementId:requirement.id,requirement:pair.hypothesis,evidence:pair.premise,context:requestId,provenance:{caseId:pilot.caseId,dataset:pilot.dataset,language:pilot.language,domain:pilot.domain,evidenceSource:pilot.evidenceSource}});
        const common={...pair,requestId,binding:'LOCAL_CORRELATION_ONLY' as const};
        const reject=(reason:string)=>assessments.push({...common,status:'REJECTED',label:'UNAVAILABLE',binding:'NOT_ESTABLISHED',reasonCodes:[reason]});
        const abstain=(reason:string)=>assessments.push({...common,status:'ABSTAINED',label:'UNAVAILABLE',reasonCodes:[reason]});
        if(stopped||signal?.aborted){abstain(signal?.aborted?'NLI_CANCELLED':'NLI_STOPPED_AFTER_TIMEOUT');continue;}
        try {
          const result=await boundedInfer(adapter,request,budget,signal);
          if(signal?.aborted){abstain('NLI_CANCELLED');continue;}
          if(!result||typeof result!=='object'||Array.isArray(result)||!['ENTAILMENT','CONTRADICTION','NEUTRAL','UNAVAILABLE'].includes(result.label)||!unitScore(result.confidence)||!unitScore(result.scoreMargin)||typeof result.latencyMs!=='number'||!Number.isFinite(result.latencyMs)||result.latencyMs<0){reject('NLI_MALFORMED_OR_UNBOUND');continue;}
          if(!sameTransportProvenance(result.provenance,request.provenance)||result.adapter?.name!==identity.name||result.adapter?.version!==identity.version){reject('NLI_MALFORMED_OR_UNBOUND');continue;}
          if(result.label==='UNAVAILABLE'){abstain('NLI_UNAVAILABLE_ABSTAIN');continue;}
          assessments.push({...common,status:'AVAILABLE',label:result.label,confidence:result.confidence,scoreMargin:result.scoreMargin,latencyMs:result.latencyMs,provenance:requestId,confirmed:false,reasonCodes:['NLI_UNCALIBRATED_UNKNOWN_CONFIDENCE']});
          semantic.push({requirementId:requirement.id,label:result.label,provenance:requestId,confirmed:false,confidence:result.confidence,confidenceClass:'UNKNOWN'});
        }catch(error){const reason=signal?.aborted?'NLI_CANCELLED':error instanceof Error&&error.message==='NLI_TIMEOUT'?'NLI_TIMEOUT':'NLI_EXCEPTION'; if(reason==='NLI_TIMEOUT'||reason==='NLI_CANCELLED')stopped=true;abstain(reason);}
      }
    }
  }
  // Latency is descriptive telemetry, not part of the semantic identity.
  const body={workspaceId:snapshot.workspaceId,asOf:snapshot.asOf,policyVersion:snapshot.policyVersion,evidenceSnapshotId:snapshot.snapshotId,deterministicDecisionId:collected.decision.decisionId,policySnapshotId:refs?.policySnapshotId,registrySnapshotId:refs?.specialistRegistrySnapshotId,operational:false as const,adapter:identity,assessments};
  const semanticSnapshot=freezeDeep({snapshotId:hash({...body,assessments:assessments.map(({latencyMs:_,...a})=>a)}),...body});
  const routing=allowed&&owned.context.originalRequest?.trim()?owned.routing?.map(r=>({...r,classificationBasis:r.classificationBasis??'UNKNOWN' as const})):allowed?owned.routing:undefined;
  const decision=collected.decision.status==='INVALID'||!refs?collected.decision:evaluateDecision({...owned,routing,evidence:snapshot.evidence,registry:snapshot.registry??undefined,semantic,snapshotRefs:{...refs,semanticSnapshotId:semanticSnapshot.snapshotId}});
  return Object.freeze({snapshot:semanticSnapshot,evidenceSnapshot:snapshot,decision});
}
