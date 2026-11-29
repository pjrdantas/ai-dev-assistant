import { rc, uniqueCodes } from './catalog.js';
import { canonicalize, fingerprint, freezeDeep } from './canonical.js';
import { resolveScope } from './scope.js';
import { resolveRouting, aggregateRequestRouting } from './routing.js';
import { adjudicateEvidence } from './evidence.js';
import { resolveDependencies } from './dependencies.js';
import { reduce } from './reducer.js';
import type { DecisionInput, DecisionResult, DecisionTrace, RequirementResult, RequirementReuseResult, RoutingResult, Requirement, DomainDependencyResult, Assessment } from './types.js';

const PHASES = ['INTAKE_CONTEXT','SCOPE','ROUTING','EVIDENCE','ASSESSMENT_SEMANTIC','DEPENDENCY_CONTRADICTION','REUSE_SAFETY_SUBSET','AGGREGATION','EXECUTION_CONTROL','TRACE'] as const;
const compare = (left: string, right: string): number => left < right ? -1 : left > right ? 1 : 0;
const byId = <T extends { readonly id?: string; readonly requirementId?: string }>(left: T, right: T): number => compare(left.id ?? left.requirementId ?? '', right.id ?? right.requirementId ?? '');
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const triState = (value: unknown): value is 'E'|'I'|'U' => value === 'E' || value === 'I' || value === 'U';
const condition = (value: unknown): value is 'TRUE'|'FALSE'|'UNKNOWN' => value === 'TRUE' || value === 'FALSE' || value === 'UNKNOWN';
const nonempty = (value:unknown):value is string => typeof value==='string' && value.length>0;
const optionalBool=(value:unknown):boolean=>value===undefined||typeof value==='boolean';
const license=(value:unknown):boolean=>value===undefined||value==='KNOWN'||value==='UNKNOWN'||triState(value);
const dependencyKind = (value: unknown): value is 'REQUIRED'|'CONDITIONAL'|'COLLABORATIVE' => value === 'REQUIRED' || value === 'CONDITIONAL' || value === 'COLLABORATIVE';
function validRequirement(value: unknown): boolean { if (!isRecord(value) || typeof value.id !== 'string' || value.id.length === 0) return false; if (value.kind !== undefined && !['ATOMIC','COMPOSITE','PREFERENCE','AUXILIARY'].includes(value.kind as string)) return false; if (value.priority !== undefined && !['MUST','OPTIONAL_REQUESTED','PREFERENCE_OUT_OF_SCOPE','SHOULD','PREFERENCE'].includes(value.priority as string)) return false; if (value.parentRequirementId !== undefined && !nonempty(value.parentRequirementId)) return false; if (!optionalBool(value.independentlyDeliverable)) return false; if (value.dependencies !== undefined && (!Array.isArray(value.dependencies) || value.dependencies.some(item => typeof item !== 'string' && (!isRecord(item) || typeof item.id !== 'string' || (item.kind !== undefined && !dependencyKind(item.kind)) || (item.condition !== undefined && !condition(item.condition)) || ((item.sourceDomainId !== undefined || item.targetDomainId !== undefined || item.domainCompatibility !== undefined) && (!nonempty(item.sourceDomainId) || !nonempty(item.targetDomainId) || (item.domainCompatibility !== undefined && !triState(item.domainCompatibility)))))))) return false; return value.condition === undefined || condition(value.condition); }
function validEvidence(value: unknown): boolean { if (!isRecord(value) || typeof value.id !== 'string' || value.id.length === 0 || typeof value.workspaceId !== 'string' || !Array.isArray(value.requirementIds) || value.requirementIds.some(item => typeof item !== 'string' || item.length === 0)) return false; if (value.integrity !== undefined && value.integrity !== 'VALID' && value.integrity !== 'INVALID' && value.integrity !== 'UNKNOWN' && !triState(value.integrity)) return false; if (value.compatibility !== undefined && value.compatibility !== 'COMPATIBLE' && value.compatibility !== 'INCOMPATIBLE' && value.compatibility !== 'UNKNOWN' && !triState(value.compatibility)) return false; if (value.eligible !== undefined && value.eligible !== 'ELIGIBLE' && value.eligible !== 'INELIGIBLE' && value.eligible !== 'UNKNOWN' && !triState(value.eligible)) return false; if (value.validity !== undefined && value.validity !== 'VALID' && value.validity !== 'EXPIRED' && value.validity !== 'UNKNOWN') return false; return true; }
function validRouting(value: unknown): boolean { if (!isRecord(value) || typeof value.requirementId !== 'string' || !Array.isArray(value.alternatives) || value.alternatives.some(item => !isRecord(item) || typeof item.routeId !== 'string' || !triState(item.qualification) || !triState(item.enablement) || !triState(item.availability) || !triState(item.compatibility) || !license(item.license) || (item.domainId!==undefined&&!nonempty(item.domainId)) || !optionalBool(item.collaborator) || !optionalBool(item.requiresModelLicense) || (item.domainClass!==undefined&&!['SUPPORTED','MIXED_DOMAIN','OUT_OF_DOMAIN','UNKNOWN'].includes(item.domainClass as string)))) return false; return (value.operator === undefined || value.operator === 'AND' || value.operator === 'OR') && (value.classificationBasis===undefined||['CONTEXTUAL','KEYWORD_ONLY','UNKNOWN'].includes(value.classificationBasis as string)) && new Set(value.alternatives.map(x=>(x as Record<string,unknown>).routeId)).size===value.alternatives.length; }
function validSemantic(value: unknown): boolean { return isRecord(value) && typeof value.requirementId === 'string' && (value.confidence===undefined || typeof value.confidence==='number'&&Number.isFinite(value.confidence)&&value.confidence>=0&&value.confidence<=1) && (value.confidenceClass===undefined||['LOW','ADEQUATE','UNKNOWN'].includes(value.confidenceClass as string)) && (value.label === 'ENTAILMENT' || value.label === 'CONTRADICTION' || value.label === 'NEUTRAL' || value.label === 'UNAVAILABLE'); }
function validRegistry(value: unknown): boolean { return isRecord(value) && typeof value.version === 'string' && Array.isArray(value.specialists) && value.specialists.every(item => isRecord(item) && typeof item.id === 'string' && typeof item.domainId === 'string' && triState(item.qualification) && triState(item.enablement) && triState(item.availability) && triState(item.compatibility) && license(item.license) && optionalBool(item.requiresModelLicense)) && new Set(value.specialists.map(x=>(x as Record<string,unknown>).id)).size===value.specialists.length; }
function validAction(value: unknown): boolean { return isRecord(value) && (value.kind === 'INFORMATIONAL' || value.kind === 'EXTERNAL_AUTHORITY' || value.kind === 'PROHIBITED' || value.kind === 'WORKSPACE_WRITE'); }

function validSnapshotRefs(value: unknown): boolean {
  const hash = (v: unknown): boolean => typeof v === 'string' && /^sha256:[0-9a-f]{64}$/.test(v);
  return isRecord(value) && hash(value.evidenceSnapshotId) && hash(value.policySnapshotId) && (value.specialistRegistrySnapshotId === undefined || hash(value.specialistRegistrySnapshotId)) && (value.semanticSnapshotId === undefined || hash(value.semanticSnapshotId));
}
function validEnvelope(value: unknown): value is DecisionInput {
  if (!isRecord(value) || !isRecord(value.context)) return false;
  const context = value.context;
  return typeof context.workspaceId === 'string' &&
    Array.isArray(context.authorizedWorkspaceIds) &&
    context.authorizedWorkspaceIds.every(item => typeof item === 'string') &&
    typeof context.asOf === 'string' &&
    Array.isArray(value.requirements) && value.requirements.every(validRequirement) &&
    Array.isArray(value.evidence) && value.evidence.every(validEvidence) &&
    (value.routing === undefined || Array.isArray(value.routing) && value.routing.every(validRouting)) &&
    (value.semantic === undefined || Array.isArray(value.semantic) && value.semantic.every(validSemantic)) &&
    (value.registry === undefined || validRegistry(value.registry)) &&
    (value.action === undefined || validAction(value.action)) &&
    (value.snapshotRefs === undefined || validSnapshotRefs(value.snapshotRefs));
}

export function evaluateDecision(input: DecisionInput): DecisionResult {
  if (!validEnvelope(input)) return invalid(input, [rc('INVALID_INPUT')]);
  const frozen = freezeDeep(structuredClone(input));
  const context = frozen.context;
  const safeSnapshotRefs = frozen.snapshotRefs ? { evidenceSnapshotId: frozen.snapshotRefs.evidenceSnapshotId, policySnapshotId: frozen.snapshotRefs.policySnapshotId, ...(frozen.snapshotRefs.specialistRegistrySnapshotId ? { specialistRegistrySnapshotId: frozen.snapshotRefs.specialistRegistrySnapshotId } : {}), ...(frozen.snapshotRefs.semanticSnapshotId ? { semanticSnapshotId: frozen.snapshotRefs.semanticSnapshotId } : {}) } : undefined;
  if (frozen.requirements.length === 0) return invalid(frozen, [rc('INVALID_INPUT')]);
  if (!context.authorizedWorkspaceIds.includes(context.workspaceId)) return invalid(frozen, [rc('UNAUTHORIZED_CONTEXT'), rc('UNAUTHORIZED_GLOBAL_CONTEXT')]);
  const ids = frozen.requirements.map(requirement => requirement.id);
  if (ids.some((id, index) => !id || ids.indexOf(id) !== index)) return invalid(frozen, [rc('DUPLICATE_REQUIREMENT_ID')]);

  if(frozen.routing && new Set(frozen.routing.map(r=>r.requirementId)).size!==frozen.routing.length)return invalid(frozen,[rc('INVALID_INPUT')]);
  const originalById=new Map(frozen.requirements.map(r=>[r.id,r]));
  for(const r of frozen.requirements){
    const ancestors=new Set([r.id]);let parent=r.parentRequirementId;
    while(parent!==undefined){const item=originalById.get(parent);if(!item||item.kind!=='COMPOSITE'||ancestors.has(parent))return invalid(frozen,[rc('INVALID_INPUT')]);ancestors.add(parent);parent=item.parentRequirementId;}
  }
  // An inactive parent excludes its descendants; explicit children are not independent requests.
  const disabled=(r:Requirement):boolean=>r.active===false||r.excluded===true||r.condition==='FALSE'||r.priority==='PREFERENCE_OUT_OF_SCOPE';
  const underInactive=(r:Requirement):boolean=>{let parent=r.parentRequirementId;while(parent!==undefined){const item=originalById.get(parent)!;if(disabled(item))return true;parent=item.parentRequirementId;}return false;};
  const scopedRequirements=frozen.requirements.map(r=>underInactive(r)?{...r,active:false}:r);
  const initialScope = resolveScope(scopedRequirements);
  const children=new Map<string,Requirement[]>();
  for(const r of initialScope.candidates){if(r.parentRequirementId){const list=children.get(r.parentRequirementId)??[];list.push(r);children.set(r.parentRequirementId,list);}}
  // Explicit hierarchy contributes required closure edges, not invented positive evidence.
  const initialById=new Map(initialScope.candidates.map(r=>[r.id,r]));
  const scope={...initialScope,candidates:initialScope.candidates.map(r=>{
    const dependencies=[...(r.dependencies??[])];let parent=r.parentRequirementId;
    while(parent){const ancestor=initialById.get(parent);if(!ancestor)break;
      // An explicitly decomposed delivery must still respect the parent's contracted prerequisites.
      if(ancestor.indivisible!==true&&(children.get(parent)??[]).every(c=>c.independentlyDeliverable===true))dependencies.push(...(ancestor.dependencies??[]));
      parent=ancestor.parentRequirementId;
    }
    const descendants=children.get(r.id)??[];
    for(const child of descendants)if(!dependencies.some(d=>typeof d==='string'?d===child.id:d.id===child.id))dependencies.push(child.id);
    return dependencies.length?{...r,dependencies}:r;
  })};

  if (scope.candidates.length === 0) return emptyValid({ ...frozen, snapshotRefs: safeSnapshotRefs }, scope.reasonCodes);

  const providedRouting = resolveRouting(frozen.routing ?? [], frozen.registry);
  const routing: RoutingResult[] = scope.candidates.map(requirement => {
    const existing = providedRouting.find(item => item.requirementId === requirement.id);
    if (!existing) return unknownRouting(requirement.id);
    if (requirement.condition !== 'UNKNOWN') return existing;
    return { ...existing, aggregateEligibility: 'UNKNOWN', selectionEligible: false, reasonCodes: uniqueCodes([...existing.reasonCodes, rc('ELIGIBILITY_UNKNOWN')]) };
  });
  const routeById = new Map(routing.map(item => [item.requirementId, item]));
  const observed = new Map<string, Assessment>();
  const assessments: RequirementResult[] = scope.candidates.map(requirement => {
    const route = routeById.get(requirement.id) ?? unknownRouting(requirement.id);
    const result = adjudicateEvidence(requirement, frozen.evidence, context.workspaceId, frozen.semantic ?? [], context.purpose);
    observed.set(requirement.id, result.coverage);
    if (requirement.condition === 'UNKNOWN') return { ...result, coverage: 'U', safe: false, residual: true, reasonCodes: uniqueCodes([...result.reasonCodes, rc('CONDITIONAL_UNKNOWN')]) };
    if (!route.selectionEligible) {
      return { ...result, coverage: result.coverage === 'S' ? 'U' : result.coverage, safe: false, residual: true, reasonCodes: uniqueCodes([...result.reasonCodes, route.aggregateEligibility === 'UNKNOWN' ? rc('ELIGIBILITY_UNKNOWN') : rc('CAPABILITY_NOT_QUALIFIED'), ...route.reasonCodes]) };
    }
    return result;
  });

  // Derive composite coverage from actual descendants (C > M > U > S).
  // An explicit composite does not require a redundant parent evidence claim.
  const byAssessment=new Map(assessments.map(r=>[r.requirementId,r]));
  const byRequirement=new Map(scope.candidates.map(r=>[r.id,r]));
  const rank:Record<Assessment,number>={S:0,U:1,M:2,C:3};
  function rollup(id:string):RequirementResult {
    const current=byAssessment.get(id)!;const descendants=children.get(id);
    if(!descendants?.length)return current;
    const childResults=descendants.map(r=>rollup(r.id));
    const worst=childResults.reduce<Assessment>((a,b)=>rank[b.coverage]>rank[a]?b.coverage:a,'S');
    const requirement=byRequirement.get(id)!;
    const coverage:Assessment=current.coverage==='C'||worst==='C'?'C':current.coverage==='M'||worst==='M'?'M':requirement.condition==='UNKNOWN'||current.limitations.includes('CONFLICTING_EVIDENCE_PAYLOAD')?'U':worst;
    const safe=coverage==='S'&&childResults.every(r=>r.safe)&&requirement.reuseAllowed!==false&&(!providedRouting.some(r=>r.requirementId===id)||routeById.get(id)?.selectionEligible===true);
    const reasons=uniqueCodes([...childResults.flatMap(r=>r.reasonCodes),...(current.coverage==='C'||current.coverage==='M'||current.limitations.includes('CONFLICTING_EVIDENCE_PAYLOAD')?current.reasonCodes:[]),...(safe?[]:[rc('COMPOSITE_INCOMPLETE')])]);
    const result:RequirementResult={...current,coverage,safe,residual:!safe,evidenceRefs:[...new Set([...current.evidenceRefs,...childResults.flatMap(r=>r.evidenceRefs)])].sort(compare),reasonCodes:reasons,limitations:[...current.limitations,...childResults.flatMap(r=>r.limitations)].sort(compare)};
    byAssessment.set(id,result);return result;
  }
  for(const id of [...children.keys()].sort(compare))rollup(id);
  for(const r of scope.candidates){
    let parent=r.parentRequirementId;
    while(parent){const ancestor=byRequirement.get(parent);if(!ancestor){const current=byAssessment.get(r.id)!;byAssessment.set(r.id,{...current,safe:false,residual:true,reasonCodes:uniqueCodes([...current.reasonCodes,rc('DEPENDENCY_UNRESOLVED')])});break;}const original=assessments.find(a=>a.requirementId===parent);if(ancestor.condition==='UNKNOWN'||ancestor.reuseAllowed===false||(providedRouting.some(x=>x.requirementId===parent)&&routeById.get(parent)?.selectionEligible!==true)||original?.coverage==='C'||original?.coverage==='M'||original?.limitations.includes('CONFLICTING_EVIDENCE_PAYLOAD')){const current=byAssessment.get(r.id)!;byAssessment.set(r.id,{...current,safe:false,residual:true,reasonCodes:uniqueCodes([...current.reasonCodes,rc('DEPENDENCY_UNRESOLVED')])});break;}parent=ancestor.parentRequirementId;}
  }
  // An explicit compatibility assertion may not refer to a different route/domain.
  // The evidence boundary still has to substantiate the assertion; here it is synthetic.
  const boundCandidates=scope.candidates.map(r=>({...r,dependencies:r.dependencies?.map(d=>{
    if(typeof d==='string'||!d.sourceDomainId||!d.targetDomainId||d.sourceDomainId===d.targetDomainId)return d;
    const source=routeById.get(r.id)?.primaryDomainIds??[];const target=routeById.get(d.id)?.primaryDomainIds??[];
    const bound=source.includes(d.sourceDomainId)&&target.includes(d.targetDomainId);
    return {...d,domainCompatibility:d.domainCompatibility==='I'?'I' as const:bound?(d.domainCompatibility??'U'):'U' as const};
  })}));
  const domainEdges:DomainDependencyResult[]=boundCandidates.flatMap(r=>(r.dependencies??[]).flatMap(d=>typeof d!=='string'&&d.sourceDomainId&&d.targetDomainId&&d.sourceDomainId!==d.targetDomainId&&d.condition!=='FALSE'&&d.kind!=='COLLABORATIVE'?[{fromRequirementId:r.id,toRequirementId:d.id,sourceDomainId:d.sourceDomainId,targetDomainId:d.targetDomainId,compatibility:d.domainCompatibility??'U'}]:[]));
  const crossDomain = domainEdges.length>0 || scope.candidates.some(requirement => (requirement.dependencies ?? []).length > 0 && requirement.deliveryUnit && requirement.deliveryUnit !== requirement.id);
  const dependency = resolveDependencies(boundCandidates, [...byAssessment.values()]);
  const globalBlock = dependency.globalBlock;
  const deliverableResults = [...dependency.results.values()].filter(result => {
    const requirement = scope.candidates.find(candidate => candidate.id === result.requirementId);
    if(!requirement||requirement.kind==='AUXILIARY'||requirement.auxiliary)return false;
    // Count an indivisible parent once; decomposed children are exposed only when
    // every direct child is explicitly independently deliverable, otherwise keep parent atomic.
    const decomposes=(id:string):boolean=>{const parent=byRequirement.get(id);const list=children.get(id);return !!list?.length&&parent?.indivisible!==true&&list.every(c=>c.independentlyDeliverable===true);};
    let parent=requirement.parentRequirementId;
    while(parent){if(!decomposes(parent))return false;parent=byRequirement.get(parent)?.parentRequirementId;}
    return !decomposes(requirement.id);
  });
  const reduced = reduce(deliverableResults, globalBlock, frozen.action);
  const reused = new Set(reduced.reused);
  const ordered = [...dependency.results.values()].sort((left, right) => compare(left.requirementId, right.requirementId)).map((item): RequirementReuseResult => {
    const requirement = byRequirement.get(item.requirementId)!;
    const route = routeById.get(item.requirementId);
    const blocked = globalBlock || requirement.reuseAllowed === false || item.dependencyStatus !== 'CLOSED'
      || item.reasonCodes.includes('DEPENDENCY_UNRESOLVED') || item.coverage === 'C';
    const eligibility = blocked || route?.aggregateEligibility === 'NONE' ? 'BLOCKED'
      : route?.selectionEligible !== true || requirement.condition === 'UNKNOWN' ? 'UNDETERMINED' : 'ELIGIBLE';
    const effectiveState = eligibility === 'ELIGIBLE' && item.safe && item.evidenceRefs.length > 0 && reused.has(item.requirementId) ? 'SATISFIED'
      : eligibility === 'ELIGIBLE' && item.coverage === 'M' && item.residual ? 'PENDING' : 'UNDETERMINED';
    return { ...item, observedCoverage: children.has(item.requirementId) ? item.coverage : observed.get(item.requirementId) ?? 'U', eligibility, effectiveState };
  });
  const sortedRouting = [...routing].sort((left, right) => compare(left.requirementId, right.requirementId));
  const routingAggregate = aggregateRequestRouting(sortedRouting, scope.unknown.map(r=>r.id), domainEdges);
  const reasons = uniqueCodes([
    ...scope.reasonCodes,
    ...(crossDomain ? [rc('CROSS_DOMAIN_DEPENDENCY')] : []),
    ...(globalBlock ? [rc('NON_ISOLABLE_BLOCK')] : []),
    ...sortedRouting.flatMap(item => item.reasonCodes),
    ...ordered.flatMap(item => item.reasonCodes),
    ...dependency.reasonCodes,
    ...reduced.reasons,
    ...(scope.candidates.some(r=>r.priority==='OPTIONAL_REQUESTED' && reduced.residual.includes(r.id))?[rc('OPTIONAL_RESIDUAL')]:[]),
    rc('TRACE_CANONICAL'),
  ]);
  const limitations = [...ordered.flatMap(item => item.limitations), ...(scope.unknown.length ? ['MATERIAL_SCOPE_UNKNOWN'] : []), ...(globalBlock ? ['GLOBAL_BLOCK_FROM_INDISPENSABLE_DEPENDENCY'] : [])].sort(compare);
  const decisionId = decisionFingerprint({...frozen,snapshotRefs:safeSnapshotRefs});
  const trace: DecisionTrace = {
    ...(safeSnapshotRefs ? { snapshotRefs: safeSnapshotRefs } : {}),
    traceVersion: '1',
    schemaVersion: 'r8-09-c.0.2',
    decisionId,
    asOf: context.asOf,
    policyVersion: context.policyVersion ?? 'r8-09-c.0.2',
    phases: [...PHASES],
    requirementRefs: ordered.map(item => item.requirementId),
    evidenceRefs: ordered.flatMap(item => item.evidenceRefs).sort(compare),
    routing: sortedRouting,
    routingAggregate,
    requirementAssessments: ordered,
    reusedRequirementIds: reduced.reused,
    residualRequirementIds: reduced.residual,
    publicDecision: reduced.decision,
    reusableCoverage: reduced.coverage,
    reuseSafety: reduced.reuseSafety,
    sideEffectRisk: reduced.gate.sideEffectRisk,
    executionAuthorization: reduced.gate.executionAuthorization,
    reasonCodes: reasons,
    limitations,
  };
  return freezeDeep({
    status: 'VALID',
    decisionId,
    requirementAssessments: ordered,
    reusedRequirementIds: reduced.reused,
    residualRequirementIds: reduced.residual,
    reusableCoverage: reduced.coverage,
    publicDecision: reduced.decision,
    reuseSafety: reduced.reuseSafety,
    sideEffectRisk: reduced.gate.sideEffectRisk,
    executionAuthorization: reduced.gate.executionAuthorization,
    routing: sortedRouting,
    routingAggregate,
    reasonCodes: reasons,
    limitations,
    trace,
  });
}

const canonicalCompare = (left: unknown,right: unknown): number => compare(JSON.stringify(canonicalize(left)),JSON.stringify(canonicalize(right)));
function decisionFingerprint(input: DecisionInput): string {
  return fingerprint({
    context: { ...input.context, authorizedWorkspaceIds: [...input.context.authorizedWorkspaceIds].sort(compare) },
    requirements: [...input.requirements].map(requirement => ({ ...requirement, dependencies: requirement.dependencies ? [...requirement.dependencies].sort((left, right) => compare(typeof left === 'string' ? left : left.id, typeof right === 'string' ? right : right.id)||canonicalCompare(left,right)) : undefined } )).sort((left,right)=>byId(left,right)||canonicalCompare(left,right)),
    evidence: [...input.evidence].map(item => ({ ...item, requirementIds: [...item.requirementIds].sort(compare) } )).sort((left,right)=>byId(left,right)||canonicalCompare(left,right)),
    routing: [...(input.routing ?? [])].map(unit => ({ ...unit, alternatives: [...unit.alternatives].sort((left, right) => compare(left.routeId, right.routeId)) })).sort((left, right) => compare(left.requirementId, right.requirementId)),
    registry: input.registry ? { ...input.registry, specialists: [...input.registry.specialists].sort((left, right) => compare(left.id, right.id)) } : undefined,
    semantic: [...(input.semantic ?? [])].sort((left, right) => compare(left.requirementId, right.requirementId)||compare(JSON.stringify(canonicalize(left)),JSON.stringify(canonicalize(right)))),
    action: input.action,
    snapshotRefs: input.snapshotRefs,
    policyVersion: input.context.policyVersion ?? 'r8-09-c.0.2',
  });
}

function unknownRouting(requirementId: string): RoutingResult {
  return { requirementId, domainClass: 'UNKNOWN', qualification: 'U', enablement: 'U', availability: 'U', compatibility: 'U', aggregateEligibility: 'UNKNOWN', selectionEligible: false, routeIds: [], reasonCodes: [rc('ELIGIBILITY_UNKNOWN'), rc('UNKNOWN_DOMAIN')] };
}

function invalid(input: unknown, reasons: readonly string[]): DecisionResult {
  const context = isRecord(input) && isRecord(input.context) ? input.context : undefined;
  const asOf = typeof context?.asOf === 'string' ? context.asOf : 'UNSPECIFIED';
  const policyVersion = typeof context?.policyVersion === 'string' ? context.policyVersion : 'r8-09-c.0.2';
  const rs = uniqueCodes(reasons);
  const trace: DecisionTrace = { traceVersion: '1', schemaVersion: 'r8-09-c.0.2', decisionId: 'invalid', asOf, policyVersion, phases: ['INTAKE_CONTEXT'], requirementRefs: [], evidenceRefs: [], routing: [], routingAggregate: aggregateRequestRouting([]), requirementAssessments: [], reusedRequirementIds: [], residualRequirementIds: [], publicDecision: 'NONE', reusableCoverage:'NONE', reuseSafety:'BLOCK', sideEffectRisk:'BLOCKED', executionAuthorization:'BLOCKED', reasonCodes: rs, limitations: ['INVALID_ENVELOPE'] };
  return freezeDeep({ status: 'INVALID', decisionId: 'invalid', requirementAssessments: [], reusedRequirementIds: [], residualRequirementIds: [], reusableCoverage: 'NONE', publicDecision: 'NONE', reuseSafety: 'BLOCK', sideEffectRisk: 'BLOCKED', executionAuthorization: 'BLOCKED', routing: [], routingAggregate: aggregateRequestRouting([]), reasonCodes: rs, limitations: ['INVALID_ENVELOPE'], trace });
}

function emptyValid(input: DecisionInput, scopeReasons: readonly string[]): DecisionResult {
  const reduced = reduce([], false, input.action);
  const reasons = uniqueCodes([...scopeReasons, rc('NO_ACTIVE_ROUTING_REQUIREMENTS'), ...reduced.reasons, rc('TRACE_CANONICAL')]);
  const decisionId = decisionFingerprint(input);
  const trace: DecisionTrace = { ...(input.snapshotRefs ? { snapshotRefs: input.snapshotRefs } : {}), traceVersion: '1', schemaVersion: 'r8-09-c.0.2', decisionId, asOf: input.context.asOf, policyVersion: input.context.policyVersion ?? 'r8-09-c.0.2', phases: [...PHASES], requirementRefs: [], evidenceRefs: [], routing: [], routingAggregate: aggregateRequestRouting([]), requirementAssessments: [], reusedRequirementIds: [], residualRequirementIds: [], publicDecision: reduced.decision, reusableCoverage: reduced.coverage, reuseSafety: reduced.reuseSafety, sideEffectRisk: reduced.gate.sideEffectRisk, executionAuthorization: reduced.gate.executionAuthorization, reasonCodes: reasons, limitations: [] };
  return freezeDeep({ status: 'VALID', decisionId, requirementAssessments: [], reusedRequirementIds: [], residualRequirementIds: [], reusableCoverage: reduced.coverage, publicDecision: reduced.decision, reuseSafety: reduced.reuseSafety, sideEffectRisk: reduced.gate.sideEffectRisk, executionAuthorization: reduced.gate.executionAuthorization, routing: [], routingAggregate: aggregateRequestRouting([]), reasonCodes: reasons, limitations: [], trace });
}
