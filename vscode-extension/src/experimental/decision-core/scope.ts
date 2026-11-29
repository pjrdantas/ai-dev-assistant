import { rc } from './catalog.js';
import type { Requirement } from './types.js';
export interface Scope { readonly candidates: readonly Requirement[]; readonly excluded: readonly Requirement[]; readonly unknown: readonly Requirement[]; readonly reasonCodes: readonly string[]; }
export function resolveScope(requirements: readonly Requirement[]): Scope {
  const candidates: Requirement[]=[]; const excluded: Requirement[]=[]; const unknown: Requirement[]=[]; const reasons:string[]=[];
  for(const req of requirements){
    if(req.active===false){excluded.push(req);continue;}
    if(req.excluded){excluded.push(req);reasons.push(rc('EXPLICIT_SCOPE_EXCLUSION'));continue;}
    if(req.condition==='FALSE' || req.priority==='PREFERENCE_OUT_OF_SCOPE' || req.kind==='PREFERENCE' && req.requested!==true){excluded.push(req);reasons.push(req.priority==='PREFERENCE_OUT_OF_SCOPE'?rc('PREFERENCE_OUT_OF_SCOPE'):rc('CONDITIONAL_INACTIVE'));continue;}
    if(req.condition==='UNKNOWN'){unknown.push(req);reasons.push(rc('CONDITIONAL_UNKNOWN')); candidates.push(req);continue;}
    if(req.condition==='TRUE') reasons.push(rc('CONDITIONAL_ACTIVE'));
    if(req.kind==='PREFERENCE' && req.requested!==true){excluded.push(req);reasons.push(rc('PREFERENCE_OUT_OF_SCOPE'));continue;}
    if(req.priority==='OPTIONAL_REQUESTED' || req.requested===true || req.kind==='AUXILIARY' || req.auxiliary===true || req.priority==='MUST' || req.kind==='ATOMIC' || req.kind==='COMPOSITE') candidates.push(req);
    else unknown.push(req);
  }
  if(candidates.length===0) reasons.push(rc('NO_ACTIVE_ROUTING_REQUIREMENTS'));
  return {candidates,excluded,unknown,reasonCodes:[rc('SCOPE_VALIDATED'),...reasons]};
}
