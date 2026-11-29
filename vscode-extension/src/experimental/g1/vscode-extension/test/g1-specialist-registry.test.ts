import assert from 'node:assert/strict';
import test from 'node:test';
import {G1_MANIFESTS,G1_CAPABILITY_INDEX} from '../src/experimental/g1/catalog.js';
import {buildG1Registry,type G1CapabilityStatus} from '../src/experimental/g1/registry.js';
import {routeG1} from '../src/experimental/g1/router.js';
const qualified=(capabilityId:string):G1CapabilityStatus=>({capabilityId,qualification:'QUALIFIED',qualificationEvidenceRefs:['qualified:evidence:fixture'],enablement:'ENABLED',availability:'AVAILABLE'});
const contextual=(requirementId:string,...capabilityIds:string[])=>({requirementId,capabilityIds,classificationBasis:'CONTEXTUAL' as const});
test('G1 catalog declares exactly seven separate domains',()=>{
 assert.deepEqual(G1_MANIFESTS.map(x=>x.domainId),['java','angular','mainframe','product-owner','project-management','ux','qa']);
 assert.equal(new Set(G1_MANIFESTS.flatMap(x=>x.capabilities.map(c=>c.capabilityId))).size,G1_CAPABILITY_INDEX.size);
 assert.ok(G1_CAPABILITY_INDEX.has('mainframe.ims'));
 assert.ok(G1_CAPABILITY_INDEX.has('mainframe.adabas'));
});
test('Catalog alone cannot qualify or enable a specialist',()=>{
 const reg=buildG1Registry([]); const result=routeG1([contextual('REQ-1','qa.strategy')],reg);
 assert.equal(result.routes[0]?.selectionEligible,false);
 assert.deepEqual(result.residualRequirementIds,['REQ-1']);
});
test('Explicit qualification evidence plus enablement and availability selects only candidate',()=>{
 const reg=buildG1Registry([qualified('qa.strategy')]); const result=routeG1([contextual('REQ-2','qa.strategy')],reg);
 assert.equal(result.routes[0]?.selectionEligible,true);
 assert.equal(result.routes[0]?.domainClass,'SUPPORTED');
 assert.equal(result.routes[0]?.aggregateEligibility,'ALL');
 assert.equal('publicDecision' in result,false);
});
test('Qualification needs evidence and cannot be silently promoted',()=>{
 assert.throws(()=>buildG1Registry([{...qualified('qa.strategy'),qualificationEvidenceRefs:[]}]),/MISSING_QUALIFICATION_EVIDENCE/);
});
test('Disabled capability is excluded independently of qualification',()=>{
 const reg=buildG1Registry([{...qualified('qa.strategy'),enablement:'DISABLED'}]);
 assert.equal(routeG1([contextual('REQ-3','qa.strategy')],reg).routes[0]?.selectionEligible,false);
});
test('Unavailable capability is excluded independently of enablement',()=>{
 const reg=buildG1Registry([{...qualified('qa.strategy'),availability:'UNAVAILABLE'}]);
 assert.equal(routeG1([contextual('REQ-3','qa.strategy')],reg).routes[0]?.selectionEligible,false);
});
test('Tech-specific requirement without a verified version does not qualify as eligible',()=>{
 const reg=buildG1Registry([qualified('java.spring')]);
 const a=routeG1([contextual('REQ-4','java.spring')],reg);
 assert.equal(a.routes[0]?.selectionEligible,false);
 assert.ok(a.routes[0]?.reasonCodes.includes('MISSING_VERSION'));
 const b=routeG1([{...contextual('REQ-4','java.spring'),verifiedVersionCapabilityIds:['java.spring']}],reg);
 assert.equal(b.routes[0]?.selectionEligible,true);
});
test('Keyword-only evidence cannot classify a domain',()=>{
 const reg=buildG1Registry([qualified('qa.strategy')]);
 const result=routeG1([{...contextual('REQ-5','qa.strategy'),classificationBasis:'KEYWORD_ONLY'}],reg);
 assert.equal(result.routes[0]?.selectionEligible,false);
 assert.equal(result.routes[0]?.domainClass,'UNKNOWN');
});
test('Unrecognized capability remains residual, never supported',()=>{
 const result=routeG1([contextual('REQ-6','unknown.fake')],buildG1Registry([]));
 assert.equal(result.routes[0]?.selectionEligible,false);
 assert.ok(result.reasonCodes.includes('UNKNOWN_DOMAIN'));
});
test('Multidomain requirement requires each capability separately',()=>{
 const reg=buildG1Registry([qualified('java.architecture'),qualified('qa.strategy')]);
 const result=routeG1([contextual('REQ-7','java.architecture','qa.strategy')],reg);
 assert.equal(result.routes[0]?.domainClass,'MIXED_DOMAIN');
 assert.equal(result.routes[0]?.selectionEligible,true);
 assert.deepEqual(result.routes[0]?.primaryDomainIds,['java','qa']);
});
test('Mixed requirement with one disabled capability cannot pass AND routing',()=>{
 const reg=buildG1Registry([qualified('java.architecture')]);
 const result=routeG1([contextual('REQ-8','java.architecture','qa.strategy')],reg);
 assert.equal(result.routes[0]?.selectionEligible,false);
});
test('Unknown intake and empty requirements abstain',()=>{
 const reg=buildG1Registry([]);
 assert.equal(routeG1([{requirementId:'REQ-9',capabilityIds:[],classificationBasis:'UNKNOWN'}],reg).routes[0]?.selectionEligible,false);
 assert.throws(()=>routeG1([contextual('REQ-10','qa.strategy'),contextual('REQ-10','java.architecture')],reg),/INVALID_REQUIREMENT_ID/);
});
test('Reject duplicate and unrecognized administrative status',()=>{
 assert.throws(()=>buildG1Registry([qualified('qa.strategy'),qualified('qa.strategy')]),/DUPLICATE_CAPABILITY_STATUS/);
 assert.throws(()=>buildG1Registry([qualified('invalid.scope')]),/UNKNOWN_CAPABILITY/);
});
import {evaluateG1Decision} from '../src/experimental/g1/integration.js';
test('G1 integration with decision core never grants execution on routing alone',()=>{
 const registry=buildG1Registry([qualified('qa.strategy')]);
 const result=evaluateG1Decision({
   context:{workspaceId:'w',authorizedWorkspaceIds:['w'],asOf:'2026-11-20T12:00:00Z',purpose:'INFORMATIONAL'},
   requirements:[{id:'REQ-A',priority:'MUST'}], evidence:[],
   action:{kind:'INFORMATIONAL'},
 },[contextual('REQ-A','qa.strategy')],registry);
 assert.equal(result.status,'VALID');
 assert.notEqual(result.publicDecision,'FULL');
 assert.equal(result.executionAuthorization,'NOT_GRANTED');
});
test('G1 integration requires explicit routing for every requirement',()=>{
 assert.throws(()=>evaluateG1Decision({context:{workspaceId:'w',authorizedWorkspaceIds:['w'],asOf:'2026-11-20'},requirements:[{id:'R'}],evidence:[]},[],buildG1Registry([])),/G1_REQUIREMENT_ROUTING_MISMATCH/);
});
