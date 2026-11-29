import {G1_CAPABILITY_INDEX,type G1Availability,type G1Enablement,type G1Qualification} from './catalog.js';
import type {RegistrySnapshot,TriState} from '../decision-core/types.js';

/** Requires explicit qualification evidence, separate enablement and observed availability. */
export interface G1CapabilityStatus {
  readonly capabilityId: string;
  readonly qualification: G1Qualification;
  readonly qualificationEvidenceRefs: readonly string[];
  readonly enablement: G1Enablement;
  readonly availability: G1Availability;
}
export interface G1Registry {
  readonly version: string;
  readonly records: ReadonlyMap<string,Readonly<G1CapabilityStatus>>;
  readonly snapshot: RegistrySnapshot;
}
const tri=(v:boolean):TriState=>v?'E':'I';
const nonempty=(s:unknown):s is string=>typeof s==='string'&&s.trim().length>0;
export function buildG1Registry(records:readonly G1CapabilityStatus[],version='g1-registry.0.1'):G1Registry {
  if(!nonempty(version))throw new Error('INVALID_REGISTRY_VERSION');
  const overrides=new Map<string,Readonly<G1CapabilityStatus>>();
  for(const item of records){
    if(!G1_CAPABILITY_INDEX.has(item.capabilityId))throw new Error('UNKNOWN_CAPABILITY');
    if(overrides.has(item.capabilityId))throw new Error('DUPLICATE_CAPABILITY_STATUS');
    if(!['PLANNED','EXPERIMENTAL','QUALIFIED','DEPRECATED'].includes(item.qualification) || !['ENABLED','DISABLED'].includes(item.enablement) || !['AVAILABLE','UNAVAILABLE'].includes(item.availability))throw new Error('INVALID_CAPABILITY_STATUS');
    if(item.qualification==='QUALIFIED'&&(!item.qualificationEvidenceRefs.length||item.qualificationEvidenceRefs.some(x=>!nonempty(x))))throw new Error('MISSING_QUALIFICATION_EVIDENCE');
    overrides.set(item.capabilityId,Object.freeze({...item,qualificationEvidenceRefs:Object.freeze([...item.qualificationEvidenceRefs])}));
  }
  const specs=[...G1_CAPABILITY_INDEX.entries()].sort(([a],[b])=>a.localeCompare(b));
  const all=new Map<string,Readonly<G1CapabilityStatus>>();
  const specialists=specs.map(([id,spec])=>{
    const state=overrides.get(id)??Object.freeze({capabilityId:id,qualification:'PLANNED' as const,qualificationEvidenceRefs:Object.freeze([] as string[]),enablement:'DISABLED' as const,availability:'UNAVAILABLE' as const});
    all.set(id,state);
    const qualified=state.qualification==='QUALIFIED'&&state.qualificationEvidenceRefs.length>0;
    return Object.freeze({id,domainId:spec.domainId,qualification:tri(qualified),enablement:tri(state.enablement==='ENABLED'),availability:tri(state.availability==='AVAILABLE'),compatibility:'U' as const,qualificationState:state.qualification,requiresModelLicense:false});
  });
  const snapshot:RegistrySnapshot=Object.freeze({version,specialists:Object.freeze(specialists)});
  return Object.freeze({version,records:all,snapshot});
}
