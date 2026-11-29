import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateDecision } from '../src/experimental/decision-core/engine.js';
import { REASON_CODES } from '../src/experimental/decision-core/catalog.js';
import type { DecisionInput, RoutingUnit } from '../src/experimental/decision-core/types.js';
const context={workspaceId:'W-A',authorizedWorkspaceIds:['W-A'],asOf:'2026-11-19T12:00:00Z',policyVersion:'test-1'} as const;
const evidence=(id:string,requirementId:string,extra:Partial<DecisionInput['evidence'][number]>={})=>({id,requirementIds:[requirementId],workspaceId:'W-A',source:'FROZEN_FIXTURE' as const,provenance:'local-synthetic',integrity:'VALID' as const,compatibility:'COMPATIBLE' as const,eligible:'ELIGIBLE' as const,validity:'VALID' as const,valid:true,sufficiency:'COMPLETE' as const,...extra});
const route=(requirementId:string,extra:Partial<RoutingUnit['alternatives'][number]>={})=>({requirementId,operator:'OR' as const,alternatives:[{routeId:'R',domainClass:'SUPPORTED' as const,qualification:'E' as const,enablement:'E' as const,availability:'E' as const,compatibility:'E' as const,...extra}]});
function input(overrides:Partial<DecisionInput>={}):DecisionInput{return {context,requirements:[{id:'A',kind:'ATOMIC',priority:'MUST'},{id:'B',kind:'ATOMIC',priority:'MUST'}],evidence:[evidence('E-A','A'),evidence('E-B','B')],routing:[route('A'),route('B')],...overrides};}
test('catalogue is closed and has 54 canonical codes',()=>{assert.equal(REASON_CODES.length,54);assert.equal(new Set(REASON_CODES).size,54);assert.equal((REASON_CODES as readonly string[]).includes('EVIDENCE_INSUFFICIENT'),false);});
test('full scope is COMPLETE/FULL/ALLOW and never grants execution',()=>{const r=evaluateDecision(input());assert.deepEqual([r.reusableCoverage,r.publicDecision,r.reuseSafety],['COMPLETE','FULL','ALLOW']);assert.deepEqual(r.reusedRequirementIds,['A','B']);assert.equal(r.executionAuthorization,'NOT_GRANTED');assert.ok(r.reasonCodes.includes('FULL_SCOPE_SATISFIED'));});
test('unknown requirement preserves independent safe subset',()=>{const r=evaluateDecision(input({evidence:[evidence('E-B','B')]}));assert.deepEqual([r.reusableCoverage,r.publicDecision,r.reuseSafety],['SUBSET','PARTIAL','RESTRICT']);assert.deepEqual(r.reusedRequirementIds,['B']);assert.deepEqual(r.residualRequirementIds,['A']);assert.ok(r.reasonCodes.includes('REQUIRED_UNKNOWN'));});
test('local contradiction is isolated and indispensable contradiction blocks globally',()=>{const local=evaluateDecision(input({evidence:[evidence('E-A','A',{contradiction:'CONFIRMED_LOCAL'}),evidence('E-B','B')]}));assert.deepEqual([local.reusableCoverage,local.publicDecision],['SUBSET','PARTIAL']);assert.deepEqual(local.reusedRequirementIds,['B']);const global=evaluateDecision(input({requirements:[{id:'A',kind:'ATOMIC'},{id:'B',kind:'ATOMIC',dependencies:['A']}],evidence:[evidence('E-A','A',{contradiction:'CONFIRMED_GLOBAL'}),evidence('E-B','B')]}));assert.deepEqual([global.reusableCoverage,global.publicDecision,global.reuseSafety],['NONE','NONE','BLOCK']);assert.ok(global.reasonCodes.includes('CRITICAL_CONTRADICTION'));});
test('unknown routing eligibility is not coverage',()=>{const r=evaluateDecision(input({routing:[route('A'),route('B',{availability:'U'})]}));assert.deepEqual(r.reusedRequirementIds,['A']);assert.ok(r.reasonCodes.includes('ELIGIBILITY_UNKNOWN'));});
test('foreign evidence is ignored while same-ID conflicting metadata fails closed',()=>{const result=evaluateDecision(input({evidence:[evidence('E-B','B'),evidence('E-A','A'),evidence('E-A','A',{provenance:'duplicate'}),{...evidence('E-X','A'),workspaceId:'W-B'}]}));assert.equal(result.publicDecision,'PARTIAL');assert.deepEqual(result.reusedRequirementIds,['B']);assert.deepEqual(result.residualRequirementIds,['A']);assert.ok(result.reasonCodes.includes('INSUFFICIENT_EVIDENCE'));});
test('invalid envelope and unauthorized context are fatal',()=>{const invalid=evaluateDecision({...input(),requirements:[{id:'A'},{id:'A'}]});assert.equal(invalid.publicDecision,'NONE');assert.ok(invalid.reasonCodes.includes('DUPLICATE_REQUIREMENT_ID'));const unauthorized=evaluateDecision({...input(),context:{...context,workspaceId:'W-B'}});assert.equal(unauthorized.publicDecision,'NONE');assert.ok(unauthorized.reasonCodes.includes('UNAUTHORIZED_CONTEXT'));});
test('action authorization is independent from informative coverage',()=>{const review=evaluateDecision(input({action:{kind:'EXTERNAL_AUTHORITY'}}));assert.equal(review.publicDecision,'FULL');assert.equal(review.executionAuthorization,'REVIEW_REQUIRED');const blocked=evaluateDecision(input({action:{kind:'PROHIBITED'}}));assert.equal(blocked.publicDecision,'FULL');assert.equal(blocked.executionAuthorization,'BLOCKED');});
test('trace is canonical for equivalent input permutations',()=>{const first=evaluateDecision(input());const second=evaluateDecision(input({requirements:[{id:'B',kind:'ATOMIC',priority:'MUST'},{id:'A',kind:'ATOMIC',priority:'MUST'}],evidence:[evidence('E-B','B'),evidence('E-A','A')],routing:[route('B'),route('A')]}));assert.deepEqual(first.trace,second.trace);assert.deepEqual(first.reasonCodes,second.reasonCodes);});
test('15 synthetic property invariants remain deterministic and fail-safe',()=>{
  const cases: readonly [string, () => void][] = [
    ['PBT-001',()=>assert.equal(evaluateDecision(input()).publicDecision,'FULL')],
    ['PBT-002',()=>assert.notEqual(evaluateDecision(input({evidence:[]})).publicDecision,'FULL')],
    ['PBT-003',()=>assert.equal(evaluateDecision({...input(),requirements:[{id:'A'},{id:'A'}]}).publicDecision,'NONE')],
    ['PBT-004',()=>assert.equal(evaluateDecision(input({requirements:[{id:'A',dependencies:['B']},{id:'B',dependencies:['A']}]})).publicDecision,'NONE')],
    ['PBT-005',()=>assert.ok(evaluateDecision(input({requirements:[{id:'A',condition:'UNKNOWN'}]})).reasonCodes.includes('CONDITIONAL_UNKNOWN'))],
    ['PBT-006',()=>assert.ok(evaluateDecision(input()).reasonCodes.includes('FULL_SCOPE_SATISFIED'))],
    ['PBT-007',()=>assert.ok(evaluateDecision(input({evidence:[evidence('E-A','A',{sufficiency:'NEGATIVE_PROOF_COMPLETE',searchCompleteness:'COMPLETE'})]})).reasonCodes.includes('NEGATIVE_PROOF_REQUIRED'))],
    ['PBT-008',()=>assert.ok(evaluateDecision(input({evidence:[evidence('E-A','A'),evidence('E-A2','A'),evidence('E-B','B')]})).reasonCodes.includes('EVIDENCE_LINK_EXPLICIT'))],
    ['PBT-009',()=>assert.equal(evaluateDecision(input({evidence:[evidence('E-B','B')]})).reuseSafety,'RESTRICT')],
    ['PBT-010',()=>assert.equal(evaluateDecision(input({requirements:[{id:'A'},{id:'B',dependencies:['A']}],evidence:[evidence('E-A','A',{contradiction:'CONFIRMED_GLOBAL'}),evidence('E-B','B')]})).reuseSafety,'BLOCK')],
    ['PBT-011',()=>assert.equal(evaluateDecision(input()).executionAuthorization,'NOT_GRANTED')],
    ['PBT-012',()=>assert.equal(evaluateDecision(input({routing:[route('A',{availability:'U'}),route('B')]})).publicDecision,'PARTIAL')],
    ['PBT-013',()=>assert.deepEqual(evaluateDecision(input()).trace.phases,['INTAKE_CONTEXT','SCOPE','ROUTING','EVIDENCE','ASSESSMENT_SEMANTIC','DEPENDENCY_CONTRADICTION','REUSE_SAFETY_SUBSET','AGGREGATION','EXECUTION_CONTROL','TRACE'])],
    ['PBT-014',()=>assert.ok(evaluateDecision(input()).reasonCodes.includes('TRACE_CANONICAL'))],
    ['PBT-015',()=>assert.deepEqual(evaluateDecision(input()),evaluateDecision(input()))],
  ];
  for (const [id, check] of cases) { try { check(); } catch (error) { throw new Error(`${id}: ${(error as Error).message}`); } }
});
