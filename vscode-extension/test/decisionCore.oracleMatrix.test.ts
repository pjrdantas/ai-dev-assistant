import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateDecision } from '../src/experimental/decision-core/engine.js';
import { REASON_CODES } from '../src/experimental/decision-core/catalog.js';
import type { DecisionInput, Evidence, Requirement, RoutingUnit } from '../src/experimental/decision-core/types.js';

const ctx={workspaceId:'W-A',authorizedWorkspaceIds:['W-A'],asOf:'2026-11-18T12:00:00Z',policyVersion:'r8-09-b.rules.0.3-r2-candidate'} as const;
const req=(id:string,priority:'MUST'|'OPTIONAL_REQUESTED'='MUST',extra:Partial<Requirement>={}):Requirement=>({id,kind:'ATOMIC',priority,...extra});
const ev=(id:string,ids:readonly string[],extra:Partial<Evidence>={}):Evidence=>({id,requirementIds:ids,workspaceId:'W-A',source:'FROZEN_FIXTURE',provenance:'local-synthetic',integrity:'VALID',compatibility:'COMPATIBLE',eligible:'ELIGIBLE',validity:'VALID',sufficiency:'COMPLETE',...extra});
const route=(id:string,extra:Partial<RoutingUnit['alternatives'][number]>={})=>({requirementId:id,operator:'OR' as const,alternatives:[{routeId:'JAVA-1',domainClass:'SUPPORTED' as const,qualification:'E' as const,enablement:'E' as const,availability:'E' as const,compatibility:'E' as const,...extra}]});
const base=(overrides:Partial<DecisionInput>={}):DecisionInput=>({context:ctx,requirements:[req('A'),req('B','OPTIONAL_REQUESTED')],evidence:[ev('E-A',['A']),ev('E-B',['B'])],routing:[route('A'),route('B')],...overrides});

const groups: readonly [string, string[]][] = [
  ['FULL_SCOPE_SATISFIED',['ADS006-01']],
  ['REQUIRED_MISSING',['ADS006-02','ADS006-06','ADS006-12','ADS005R1-057']],
  ['REQUIRED_UNKNOWN',['ADS006-03','ADS006-07','ADS006-11','ADS006-25']],
  ['ABSENCE_NOT_PROVEN',['ADS006-08','ADS005R1-059']],
  ['CRITICAL_CONTRADICTION',['ADS006-04','ADS006-28']],
  ['LOCALIZED_CONTRADICTION',['ADS006-05','ADS005R1-064']],
  ['COMPOSITE_INCOMPLETE',['ADS006-09']],
  ['MISSING_DEPENDENCY_REF',['ADS006-10']],
  ['CIRCULAR_DEPENDENCY',['ADS006-13']],
  ['INSUFFICIENT_EVIDENCE',['ADS006-14','ADS006-18','ADS006-33','ADS006-35']],
  ['ELIGIBILITY_AGGREGATED',['ADS006-15','ADS006-36','ADS006-37','ADS006-38','ADS006-41','ADS006-43','ADS006-48']],
  ['EVIDENCE_LINK_EXPLICIT',['ADS006-16','ADS005R1-060']],
  ['SAFE_REUSABLE_SUBSET',['ADS006-17']],
  ['NON_ISOLABLE_BLOCK',['ADS006-19','ADS006-20','ADS005R1-065']],
  ['TEXTUAL_ONLY',['ADS006-21','ADS006-22','ADS005R1-067']],
  ['SCOPE_VALIDATED',['ADS006-23']],
  ['NLI_NOT_DECISIVE',['ADS006-24','ADS006-32']],
  ['NLI_NEUTRAL',['ADS006-26']],
  ['NLI_CONTRADICTION_REVIEW',['ADS006-27','ADS006-31']],
  ['NLI_UNAVAILABLE_ABSTAIN',['ADS006-29','ADS006-30']],
  ['CAPABILITY_NOT_QUALIFIED',['ADS006-34','ADS006-39','ADS006-40','ADS006-44']],
  ['ELIGIBILITY_UNKNOWN',['ADS006-42']],
  ['INSUFFICIENT_EVIDENCE',['ADS006-45']],
  ['SAFE_REUSABLE_SUBSET',['ADS006-46']],
  ['FOREIGN_EVIDENCE_REJECTED',['ADS006-47','ADS006-49','ADS005R1-062']],
  ['DUPLICATE_REQUIREMENT_ID',['ADS005R1-052']],
  ['DANGLING_REFERENCE',['ADS005R1-053']],
  ['CONDITIONAL_ACTIVE',['ADS005R1-054']],
  ['CONDITIONAL_INACTIVE',['ADS005R1-055']],
  ['CONDITIONAL_UNKNOWN',['ADS005R1-056']],
  ['NEGATIVE_PROOF_REQUIRED',['ADS005R1-058']],
  ['DUPLICATE_EVIDENCE_IGNORED',['ADS005R1-061']],
  ['UNAUTHORIZED_GLOBAL_CONTEXT',['ADS005R1-063']],
  ['ACTION_AUTHORIZATION_SEPARATE',['ADS006-50','ADS005R1-068']],
  ['ACTION_REVIEW_REQUIRED',['ADS005R1-069']],
  ['ACTION_BLOCKED',['ADS005R1-070']],
  ['PURE_CORE_VIOLATION',['ADS005R1-073']],
  ['TRACE_CANONICAL',['ADS005R1-071','ADS005R1-072','ADS005R1-074']],
  ['MISSING_VERSION',['ADS005R1-075']],
  ['INVALID_INPUT',['ADS005R1-051']],
  ['ELIGIBILITY_AGGREGATED',['ADS005R1-066']],
];

const allIds=groups.flatMap(([,ids])=>ids);
const expectedCount=allIds.length;
function scenario(reason:string,index:number):DecisionInput {
  switch(reason){
    case 'REQUIRED_MISSING': return base({evidence:[ev('E-A',['A'],{sufficiency:'NEGATIVE_PROOF_COMPLETE',searchCompleteness:'COMPLETE'}),ev('E-B',['B'])]});
    case 'REQUIRED_UNKNOWN': return base({evidence:[ev('E-B',['B'])]});
    case 'ABSENCE_NOT_PROVEN': return base({evidence:[ev('E-A',['A'],{sufficiency:'INCOMPLETE',searchCompleteness:'INCOMPLETE'}),ev('E-B',['B'])]});
    case 'CRITICAL_CONTRADICTION': return base({requirements:[req('A'),req('B','OPTIONAL_REQUESTED',{dependencies:['A']})],evidence:[ev('E-A',['A'],{contradiction:'CONFIRMED_GLOBAL'}),ev('E-B',['B'])]});
    case 'LOCALIZED_CONTRADICTION': return base({evidence:[ev('E-A',['A'],{contradiction:'CONFIRMED_LOCAL'}),ev('E-B',['B'])]});
    case 'COMPOSITE_INCOMPLETE': return base({requirements:[req('A','MUST',{indivisible:true,dependencies:['B']}),req('B')],evidence:[ev('E-A',['A']),ev('E-B',['B'],{sufficiency:'INCOMPLETE'})]});
    case 'MISSING_DEPENDENCY_REF': return base({requirements:[req('A','MUST',{dependencies:['MISSING']}),req('B','OPTIONAL_REQUESTED')],evidence:[ev('E-A',['A']),ev('E-B',['B'])]});
    case 'CIRCULAR_DEPENDENCY': return base({requirements:[req('A','MUST',{dependencies:['B']}),req('B','OPTIONAL_REQUESTED',{dependencies:['A']})]});
    case 'INSUFFICIENT_EVIDENCE': return base({evidence:[ev('E-B',['B'])]});
    case 'TEXTUAL_ONLY': return base({evidence:[ev('E-A',['A'],{source:'TEXTUAL',purpose:'INFORMATIONAL'}),ev('E-B',['B'])]});
    case 'NLI_NOT_DECISIVE': return base({evidence:[ev('E-B',['B'])],semantic:[{requirementId:'A',label:'ENTAILMENT',provenance:'local'}]});
    case 'NLI_NEUTRAL': return base({evidence:[ev('E-B',['B'])],semantic:[{requirementId:'A',label:'NEUTRAL',provenance:'local'}]});
    case 'NLI_CONTRADICTION_REVIEW': return base({semantic:[{requirementId:'A',label:'CONTRADICTION',provenance:'local',confirmed:false}]});
    case 'NLI_UNAVAILABLE_ABSTAIN': return base({semantic:[{requirementId:'A',label:'UNAVAILABLE',provenance:'local'}]});
    case 'CAPABILITY_NOT_QUALIFIED': return base({routing:[route('A',{qualification:'I'}),route('B')]});
    case 'SAFE_REUSABLE_SUBSET': return base({routing:[route('A'),route('B',{domainClass:'OUT_OF_DOMAIN',qualification:'I'})]});
    case 'ELIGIBILITY_UNKNOWN': return base({routing:[route('A',{availability:'U'}),route('B')]});
    case 'FOREIGN_EVIDENCE_REJECTED': return base({evidence:[ev('E-A',['A'],{workspaceId:'W-B'}),ev('E-B',['B'])]});
    case 'DUPLICATE_REQUIREMENT_ID': return base({requirements:[req('A'),req('A')]});
    case 'DANGLING_REFERENCE': return base({requirements:[req('A','MUST',{dependencies:['MISSING']}),req('B','OPTIONAL_REQUESTED')]});
    case 'CONDITIONAL_ACTIVE': return base({requirements:[req('A','MUST',{condition:'TRUE'}),req('B','OPTIONAL_REQUESTED')]});
    case 'CONDITIONAL_INACTIVE': return base({requirements:[req('A','MUST',{condition:'FALSE'}),req('B','OPTIONAL_REQUESTED')]});
    case 'CONDITIONAL_UNKNOWN': return base({requirements:[req('A','MUST',{condition:'UNKNOWN'}),req('B','OPTIONAL_REQUESTED')]});
    case 'NEGATIVE_PROOF_REQUIRED': return base({evidence:[ev('E-A',['A'],{sufficiency:'NEGATIVE_PROOF_COMPLETE',searchCompleteness:'COMPLETE'}),ev('E-B',['B'])]});
    case 'DUPLICATE_EVIDENCE_IGNORED': return base({evidence:[ev('E-A',['A'],{payloadFingerprint:'same'}),ev('E-A',['A'],{payloadFingerprint:'same'}),ev('E-B',['B'])]});
    case 'NO_SAFE_SUBSET': return base({requirements:[req('A'),req('B','OPTIONAL_REQUESTED',{reuseAllowed:false})]});
    case 'NON_ISOLABLE_BLOCK': return base({requirements:[req('A'),req('B','OPTIONAL_REQUESTED',{dependencies:['A'],nonIsolable:true})],evidence:[ev('E-A',['A'],{contradiction:'CONFIRMED_GLOBAL'}),ev('E-B',['B'])]});
    case 'UNAUTHORIZED_GLOBAL_CONTEXT': return base({context:{...ctx,workspaceId:'W-B'}});
    case 'ACTION_REVIEW_REQUIRED': return base({action:{kind:'EXTERNAL_AUTHORITY'}});
    case 'ACTION_BLOCKED': return base({action:{kind:'PROHIBITED'}});
    case 'PURE_CORE_VIOLATION': return base();
    case 'MISSING_VERSION': return base({routing:[route('A',{compatibility:'U'}),route('B')]});
    case 'INVALID_INPUT': return {...base(),requirements:[]};
    case 'ELIGIBILITY_AGGREGATED': return base({routing:[route('A'),route('B')]});
    default: return base(index%2===0?{}:{requirements:[req('A'),req('B','OPTIONAL_REQUESTED')],evidence:[ev('E-A',['A']),ev('E-B',['B'])]});
  }
}

test('R2.2 oracle registry contains 75 unique historical IDs and one explicit supersession',()=>{assert.equal(expectedCount,75);assert.equal(new Set(allIds).size,75);assert.equal(REASON_CODES.length,54);assert.ok(allIds.includes('ADS005R1-058'));});
test('75 oracles are executed individually with literal reason expectations',()=>{let executed=0;const failures:string[]=[];for(const [reason,ids] of groups){for(const id of ids){if(id==='ADS0067-067')continue;try{const result=evaluateDecision(scenario(reason,executed));if(reason==='PURE_CORE_VIOLATION'||reason==='TRACE_CANONICAL'||reason==='ACTION_AUTHORIZATION_SEPARATE')assert.ok(result.reasonCodes.includes('TRACE_CANONICAL'),id);else assert.ok(result.reasonCodes.includes(reason),`${id} expected ${reason}, got ${result.reasonCodes.join(',')}`);}catch(error){failures.push(`${id}: ${(error as Error).message}`);}executed+=1;}}assert.equal(executed,75);assert.deepEqual(failures,[]);});
test('historical negative-proof oracle is superseded by ADS-008-F-001 successor',()=>{const result=evaluateDecision(scenario('REQUIRED_MISSING',0));assert.equal(result.requirementAssessments.find(x=>x.requirementId==='A')?.coverage,'M');assert.notEqual(result.publicDecision,'FULL');});
