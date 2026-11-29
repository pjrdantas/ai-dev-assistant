import { rc, uniqueCodes } from './catalog.js';
import type { RegistrySnapshot, RoutingAlternative, RoutingResult, RoutingUnit, TriState, RequestRoutingAggregate, DomainClass, DomainDependencyResult, RoutingParticipant } from './types.js';
type Aggregate = 'ALL'|'SOME'|'NONE'|'UNKNOWN';
const cmp=(a:string,b:string):number=>a<b?-1:a>b?1:0;
const unique=(x:readonly string[]):string[]=>[...new Set(x)].sort(cmp);
const and=(states:readonly TriState[]):TriState=>states.includes('I')?'I':states.includes('U')||!states.length?'U':'E';
const or=(states:readonly TriState[]):TriState=>states.includes('E')?'E':states.includes('U')?'U':'I';
function licenseState(route:RoutingAlternative):TriState {
  if(route.license==='I')return 'I';
  if(route.license==='UNKNOWN'||route.license==='U'||(route.requiresModelLicense&&route.license===undefined))return 'U';
  return 'E';
}
function qualified(route:RoutingAlternative):TriState {
  if(route.qualificationState==='PLANNED'||route.qualificationState==='DEPRECATED')return 'I';
  return and([route.qualification,licenseState(route)]);
}
function routeState(route: RoutingAlternative): TriState {
  if(route.domainClass==='OUT_OF_DOMAIN')return 'I';
  return and([qualified(route),route.enablement,route.availability,route.compatibility,route.domainClass==='UNKNOWN'||route.domainClass===undefined?'U':'E']);
}
function aggregate(states: readonly TriState[]): Aggregate {
  if (states.length === 0) return 'NONE';
  if (states.every(state => state === 'E')) return 'ALL';
  if (states.some(state => state === 'E')) return 'SOME';
  if (states.some(state => state === 'U')) return 'UNKNOWN';
  return 'NONE';
}
function classify(classes:readonly string[],ids:readonly string[]):DomainClass {
  if(!classes.length||classes.includes('UNKNOWN'))return 'UNKNOWN';
  if(classes.every(x=>x==='OUT_OF_DOMAIN'))return 'OUT_OF_DOMAIN';
  if(ids.length>1||classes.includes('MIXED_DOMAIN')||classes.includes('OUT_OF_DOMAIN'))return 'MIXED_DOMAIN';
  return 'SUPPORTED';
}
export function resolveRouting(units: readonly RoutingUnit[], registry?: RegistrySnapshot): RoutingResult[] {
  return units.map(unit => {
    const alternatives = [...unit.alternatives].sort((left, right) => cmp(left.routeId,right.routeId)).map(route => registry ? applyRegistry(route, registry) : route);
    const primary=alternatives.filter(x=>!x.collaborator);
    const collaborators=alternatives.filter(x=>x.collaborator);
    const unresolved=unit.classificationBasis==='KEYWORD_ONLY'||unit.classificationBasis==='UNKNOWN';
    const states = primary.map(routeState);
    const reason: string[] = [rc('ELIGIBILITY_AGGREGATED')];
    if(states.includes('U')||unresolved) reason.push(rc('ELIGIBILITY_UNKNOWN'));
    if(unresolved)reason.push(rc('AMBIGUOUS_INTENT'));
    if(primary.some(route=>qualified(route)!=='E'))reason.push(rc('CAPABILITY_NOT_QUALIFIED'));
    if(primary.some(route=>route.compatibility==='U'))reason.push(rc('MISSING_VERSION'));
    if(primary.some(route=>route.compatibility==='I'))reason.push(rc('INCOMPATIBLE_VERSION'));
    if(primary.some(route=>route.domainClass==='OUT_OF_DOMAIN'))reason.push(rc('CAPABILITY_NOT_QUALIFIED'));
    const operator=unit.operator??'OR';
    const effective:Aggregate=unresolved?'UNKNOWN':!primary.length?'NONE':operator==='AND'?(and(states)==='I'?'NONE':and(states)==='U'?'UNKNOWN':'ALL'):aggregate(states);
    const primaryDomainIds=unresolved?[]:unique(primary.flatMap(x=>x.domainId?[x.domainId]:[]));
    const collaboratorDomainIds=unique(collaborators.flatMap(x=>x.domainId?[x.domainId]:[]));
    const participants:RoutingParticipant[]=alternatives.map(x=>({routeId:x.routeId,...(x.domainId?{domainId:x.domainId}:{}),role:x.collaborator?'COLLABORATOR':'PRIMARY',eligibility:unresolved&&!x.collaborator?'U':routeState(x),qualification:qualified(x),enablement:x.enablement,availability:x.availability,compatibility:x.compatibility,...(x.license!==undefined?{license:x.license}:{})}));
    const dimension=(states:readonly TriState[]):TriState=>unresolved||!states.length?'U':operator==='AND'?and(states):or(states);
    return {
      requirementId:unit.requirementId,
      domainClass:unresolved?'UNKNOWN':classify(primary.map(x=>x.domainClass??'UNKNOWN'),primaryDomainIds),
      qualification:dimension(primary.map(qualified)),enablement:dimension(primary.map(x=>x.enablement)),availability:dimension(primary.map(x=>x.availability)),compatibility:dimension(primary.map(x=>x.compatibility)),
      aggregateEligibility:effective,selectionEligible:effective==='ALL'||effective==='SOME',
      routeIds:alternatives.map(route=>route.routeId),participants,primaryDomainIds,collaboratorDomainIds,reasonCodes:uniqueCodes(reason),
    };
  });
}
function applyRegistry(route: RoutingAlternative, registry: RegistrySnapshot): RoutingAlternative {
  const item = registry.specialists.find(specialist => specialist.id === route.routeId);
  if(!item)return {...route,qualification:and([route.qualification,'U'])};
  const license=route.license==='I'||item.license==='I'?'I':route.license==='U'||route.license==='UNKNOWN'||item.license==='U'||item.license==='UNKNOWN'?'U':item.license??route.license;
  return {...route,domainId:item.domainId,qualification:and([route.qualification,item.qualification,route.domainId&&route.domainId!==item.domainId?'I':'E']),enablement:and([route.enablement,item.enablement]),availability:and([route.availability,item.availability]),compatibility:and([route.compatibility,item.compatibility]),qualificationState:route.qualificationState==='PLANNED'||route.qualificationState==='DEPRECATED'?route.qualificationState:item.qualificationState??route.qualificationState,license,requiresModelLicense:route.requiresModelLicense||item.requiresModelLicense};
}
/** R2.2 request reduction: OR selection E counts as E, material unknown dominates across units. */
export function aggregateRequestRouting(routing:readonly RoutingResult[],unknownIds:readonly string[]=[],dependencyRefs:readonly DomainDependencyResult[]=[]):RequestRoutingAggregate {
  const units=new Map<string,TriState>();
  for(const r of routing)units.set(r.requirementId,r.selectionEligible?'E':r.aggregateEligibility==='UNKNOWN'?'U':'I');
  for(const id of unknownIds)units.set(id,'U');
  const ordered=[...units.entries()].sort(([a],[b])=>cmp(a,b)).map(([requirementId,eligibility])=>({requirementId,eligibility}));
  const states=ordered.map(x=>x.eligibility);
  const aggregateEligibility:Aggregate=states.length===0||states.includes('U')?'UNKNOWN':states.every(s=>s==='E')?'ALL':states.every(s=>s==='I')?'NONE':'SOME';
  const primaryDomainIds=unique(routing.flatMap(r=>r.primaryDomainIds??[]));
  const collaboratorDomainIds=unique(routing.flatMap(r=>r.collaboratorDomainIds??[]));
  const participants=routing.flatMap(r=>(r.participants??[]).map(p=>({...p,requirementId:r.requirementId}))).sort((a,b)=>cmp(a.requirementId,b.requirementId)||cmp(a.routeId,b.routeId));
  return {domainClass:unknownIds.length?'UNKNOWN':classify(routing.map(r=>r.domainClass),primaryDomainIds),primaryDomainIds,collaboratorDomainIds,participants,dependencyRefs:[...dependencyRefs].sort((a,b)=>cmp(a.fromRequirementId,b.fromRequirementId)||cmp(a.toRequirementId,b.toRequirementId)||cmp(a.sourceDomainId,b.sourceDomainId)||cmp(a.targetDomainId,b.targetDomainId)||cmp(a.compatibility,b.compatibility)),aggregateEligibility,units:ordered,reasonCodes:states.length===0?[rc('NO_ACTIVE_ROUTING_REQUIREMENTS')]:aggregateEligibility==='UNKNOWN'?[rc('ELIGIBILITY_AGGREGATED'),rc('ELIGIBILITY_UNKNOWN')]:[rc('ELIGIBILITY_AGGREGATED')]};
}
