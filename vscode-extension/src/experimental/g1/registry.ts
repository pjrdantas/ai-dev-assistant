import {G1_CAPABILITY_INDEX,G1_QUALIFICATION_DATASETS,type G1Availability,type G1Enablement,type G1Qualification} from './catalog.js';
import { createHash } from 'node:crypto';
import { canonicalize } from '../decision-core/canonical.js';
import type {RegistrySnapshot,TriState} from '../decision-core/types.js';

/** Requires explicit qualification evidence, separate enablement and observed availability. */
export interface G1CapabilityStatus { readonly capabilityId:string; readonly qualification:G1Qualification; readonly qualificationEvidenceRefs:readonly string[]; readonly qualificationDatasetId?:string; readonly qualificationDatasetVersion?:'g1.1.0'; readonly qualificationPassRate?:number; readonly qualificationProvenance?:string; readonly enablement:G1Enablement; readonly availability:G1Availability; }
export interface G1Registry { readonly version:string; readonly records:ReadonlyMap<string,Readonly<G1CapabilityStatus>>; readonly snapshot:RegistrySnapshot; readonly qualificationProvenanceSnapshotId:string; }
const tri=(v:boolean):TriState=>v?'E':'I'; const nonempty=(s:unknown):s is string=>typeof s==='string'&&s.trim().length>0;
export function buildG1Registry(records:readonly G1CapabilityStatus[],version='g1-registry.0.1'):G1Registry {
  if(!nonempty(version))throw new Error('INVALID_REGISTRY_VERSION');
  const overrides=new Map<string,Readonly<G1CapabilityStatus>>();
  for(const item of records){
    if(!G1_CAPABILITY_INDEX.has(item.capabilityId))throw new Error('UNKNOWN_CAPABILITY');
    if(overrides.has(item.capabilityId))throw new Error('DUPLICATE_CAPABILITY_STATUS');
    if(!['PLANNED','EXPERIMENTAL','QUALIFIED','DEPRECATED'].includes(item.qualification)||!['ENABLED','DISABLED'].includes(item.enablement)||!['AVAILABLE','UNAVAILABLE'].includes(item.availability))throw new Error('INVALID_CAPABILITY_STATUS');
    if(item.qualification==='QUALIFIED'&&(!item.qualificationEvidenceRefs.length||item.qualificationEvidenceRefs.some(x=>!nonempty(x))))throw new Error('MISSING_QUALIFICATION_EVIDENCE');
    if(item.qualification==='QUALIFIED'){
      const domain=G1_CAPABILITY_INDEX.get(item.capabilityId)?.domainId;
      const dataset=G1_QUALIFICATION_DATASETS.find(candidate=>candidate.domainId===domain);
      if(dataset===undefined||item.qualificationDatasetId!==dataset.datasetId||item.qualificationDatasetVersion!==dataset.version||item.qualificationPassRate!==dataset.minimumPassRate||!nonempty(item.qualificationProvenance))throw new Error('INVALID_QUALIFICATION_PROVENANCE');
    }
    overrides.set(item.capabilityId,Object.freeze({...item,qualificationEvidenceRefs:Object.freeze([...item.qualificationEvidenceRefs])}));
  }
  const specs=[...G1_CAPABILITY_INDEX.entries()].sort(([a],[b])=>a.localeCompare(b)); const all=new Map<string,Readonly<G1CapabilityStatus>>();
  const specialists=specs.map(([id,spec])=>{ const state=overrides.get(id)??Object.freeze({capabilityId:id,qualification:'PLANNED' as const,qualificationEvidenceRefs:Object.freeze([] as string[]),enablement:'DISABLED' as const,availability:'UNAVAILABLE' as const}); all.set(id,state); const qualified=state.qualification==='QUALIFIED'&&state.qualificationEvidenceRefs.length>0; return Object.freeze({id,domainId:spec.domainId,qualification:tri(qualified),enablement:tri(state.enablement==='ENABLED'),availability:tri(state.availability==='AVAILABLE'),compatibility:'E' as const,qualificationState:state.qualification,requiresModelLicense:false}); });
  const snapshot:RegistrySnapshot=Object.freeze({version,specialists:Object.freeze(specialists)});
  const qualificationProvenanceSnapshotId=`sha256:${createHash('sha256').update(JSON.stringify(canonicalize([...all.values()].map(item=>({capabilityId:item.capabilityId,qualification:item.qualification,qualificationEvidenceRefs:item.qualificationEvidenceRefs,qualificationDatasetId:item.qualificationDatasetId,qualificationDatasetVersion:item.qualificationDatasetVersion,qualificationPassRate:item.qualificationPassRate,qualificationProvenance:item.qualificationProvenance})))),'utf8').digest('hex')}`;
  return Object.freeze({version,records:all,snapshot,qualificationProvenanceSnapshotId});
}
