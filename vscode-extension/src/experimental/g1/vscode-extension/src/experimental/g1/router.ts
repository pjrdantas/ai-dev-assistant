import {G1_CAPABILITY_INDEX} from './catalog.js';
import type {G1Registry} from './registry.js';
import {resolveRouting} from '../decision-core/routing.js';
import type {RoutingResult,RoutingUnit,RoutingAlternative} from '../decision-core/types.js';

/** Intake must come from structured, traceable analysis — not guessed keywords. */
export interface G1IntakeRequirement {
  readonly requirementId:string;
  readonly capabilityIds:readonly string[];
  readonly classificationBasis:'CONTEXTUAL'|'KEYWORD_ONLY'|'UNKNOWN';
  readonly verifiedVersionCapabilityIds?:readonly string[];
}
export interface G1RoutingSummary {
  readonly routes:readonly RoutingResult[];
  readonly requiredCapabilityIds:readonly string[];
  readonly residualRequirementIds:readonly string[];
  readonly reasonCodes:readonly string[];
}
export function buildG1RoutingUnits(intake:readonly G1IntakeRequirement[],registry:G1Registry):readonly RoutingUnit[] {
  const ids=new Set<string>();
  const units:RoutingUnit[]=intake.map(r=>{
    if(typeof r.requirementId!=='string'||!r.requirementId.trim()||ids.has(r.requirementId))throw new Error('INVALID_REQUIREMENT_ID');
    ids.add(r.requirementId);
    if(!Array.isArray(r.capabilityIds)||!['CONTEXTUAL','KEYWORD_ONLY','UNKNOWN'].includes(r.classificationBasis))throw new Error('INVALID_INTAKE');
    const selected=[...new Set(r.capabilityIds)].sort();
    const verified=new Set(r.verifiedVersionCapabilityIds??[]);
    const alternatives:RoutingAlternative[]=selected.map(id=>{
      const entry=G1_CAPABILITY_INDEX.get(id);
      if(!entry)return {routeId:id,domainClass:'UNKNOWN',qualification:'U',enablement:'U',availability:'U',compatibility:'U'};
      const status=registry.records.get(id);
      if(!status)throw new Error('INVALID_REGISTRY');
      return {routeId:id,domainId:entry.domainId,domainClass:'SUPPORTED',qualification:status.qualification==='QUALIFIED'&&status.qualificationEvidenceRefs.length>0?'E':'I',enablement:status.enablement==='ENABLED'?'E':'I',availability:status.availability==='AVAILABLE'?'E':'I',compatibility:entry.capability.requiresVersionEvidence&&!verified.has(id)?'U':'E',qualificationState:status.qualification};
    });
    return {requirementId:r.requirementId,alternatives,operator:'AND',classificationBasis:r.classificationBasis};
  });
  // Registry health/status already applied at capability level; resolveRouting performs final tri-state aggregation.
  return Object.freeze(units.map(unit=>Object.freeze({...unit,alternatives:Object.freeze([...unit.alternatives])})));
}
export function routeG1(intake:readonly G1IntakeRequirement[],registry:G1Registry):G1RoutingSummary {
  const routes=resolveRouting(buildG1RoutingUnits(intake,registry));
  const requiredCapabilityIds=[...new Set(intake.flatMap(x=>x.capabilityIds))].sort();
  const residualRequirementIds=routes.filter(x=>!x.selectionEligible).map(x=>x.requirementId).sort();
  const reasonCodes=[...new Set(routes.flatMap(x=>x.reasonCodes).concat(requiredCapabilityIds.some(x=>!G1_CAPABILITY_INDEX.has(x))?['UNKNOWN_DOMAIN']:[]))].sort();
  return Object.freeze({routes:Object.freeze(routes),requiredCapabilityIds:Object.freeze(requiredCapabilityIds),residualRequirementIds:Object.freeze(residualRequirementIds),reasonCodes:Object.freeze(reasonCodes)});
}
