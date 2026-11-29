'use strict';
// Named synthetic fixture families in R2.2 §2; independent literal expectations.
// This does not claim full normative envelope-field coverage or operational authenticity.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const dir=path.resolve(process.argv[2]);
const {evaluateDecision:run}=require(path.join(dir,'decision-core/engine.js'));
const {syntheticRecord,evaluateWithEvidenceAdapters,SyntheticEvidenceAdapter,InMemoryEvidenceAdapterRegistry}=require(path.join(dir,'evidence/adapters.js'));
const ctx={workspaceId:'W-A',authorizedWorkspaceIds:['W-A'],asOf:'2026-11-19T12:00:00Z',policyVersion:'r8-09-c.0.2',purpose:'INFORMATIONAL'};
const q=(id,extra={})=>({id,kind:'ATOMIC',priority:'MUST',condition:'TRUE',...extra});
const e=(id,extra={})=>({id:'ev-'+id,requirementIds:[id],workspaceId:'W-A',source:'FROZEN_FIXTURE',provenance:'fixture',integrity:'VALID',compatibility:'COMPATIBLE',eligible:'ELIGIBLE',validity:'VALID',sufficiency:'COMPLETE',...extra});
const alt=(id,extra={})=>({routeId:id,domainId:'JAVA',domainClass:'SUPPORTED',qualification:'E',enablement:'E',availability:'E',compatibility:'E',...extra});
const route=(id,alternatives=[alt('JAVA-'+id)])=>({requirementId:id,alternatives,operator:'OR'});
const action={kind:'INFORMATIONAL',classified:true};
const base=(requirements=[q('A'),q('B',{priority:'OPTIONAL_REQUESTED'})],evidence=requirements.map(r=>e(r.id)),extra={})=>({context:ctx,requirements,evidence,routing:requirements.map(r=>route(r.id)),action,...extra});
const cov=(r,id)=>r.requirementAssessments.find(x=>x.requirementId===id)?.coverage;
const triplets={FULL:['COMPLETE','FULL','ALLOW'],PARTIAL:['SUBSET','PARTIAL','RESTRICT'],NONE:['NONE','NONE','BLOCK']};
function expect(r,decision,reused,residual,states={},auth='NOT_GRANTED'){
 assert.deepEqual([r.reusableCoverage,r.publicDecision,r.reuseSafety],triplets[decision]);assert.deepEqual(r.reusedRequirementIds,reused);assert.deepEqual(r.residualRequirementIds,residual);
 for(const [id,state] of Object.entries(states))assert.equal(cov(r,id),state);
 assert.equal(r.executionAuthorization,auth);
 for(const k of ['publicDecision','reusableCoverage','reuseSafety','sideEffectRisk','executionAuthorization','reusedRequirementIds','residualRequirementIds','decisionId'])assert.deepEqual(r.trace[k],r[k]);
 assert.ok(Object.isFrozen(r.trace));
}
const record=(ev,content={fact:'synthetic'})=>syntheticRecord('local','LOCAL_MEMORY',ev,content);
const negative=record(e('A',{sufficiency:'NEGATIVE_PROOF_COMPLETE',searchCompleteness:'COMPLETE'}),{absence:true,sources:['S1','S2']});
negative.negativeProof={evidenceId:'ev-A',requirementId:'A',searchCompleteness:'COMPLETE',sufficient:true,authorizedSources:['S1','S2'],searchedSources:['S1','S2'],scope:'A',asOf:ctx.asOf,policyVersion:ctx.policyVersion,absenceCriterion:'synthetic absence'};
function adapted(input,records,negativeSearchPlans){return evaluateWithEvidenceAdapters({...input,evidence:[]},new InMemoryEvidenceAdapterRegistry().register(new SyntheticEvidenceAdapter('local','LOCAL_MEMORY',records)),{policyVersion:ctx.policyVersion,asOf:ctx.asOf,allowedSources:['LOCAL_MEMORY'],deterministicOnly:true,negativeSearchPlans});}
const plan=[{requirementId:'A',sourceIds:['S1','S2'],scope:'A',absenceCriterion:'synthetic absence'}];
const fixtures={
 'F-A':()=>{const x=adapted(base(),[record(e('A')),record(e('B'))]);expect(x.decision,'FULL',['A','B'],[],{A:'S',B:'S'});assert.equal(x.decision.trace.snapshotRefs.evidenceSnapshotId,x.snapshot.snapshotId);assert.equal(x.snapshot.operational,false)},
 'F-B':()=>{const x=adapted(base(),[negative,record(e('B'))],plan);expect(x.decision,'PARTIAL',['B'],['A'],{A:'M',B:'S'});assert.equal(x.snapshot.negativeProofs.length,1)},
 'F-C':()=>{const x=adapted(base([q('A')]),[{...negative,negativeProof:{...negative.negativeProof,searchedSources:['S1']}}],plan);expect(x.decision,'NONE',[],['A'],{A:'U'});assert.equal(x.snapshot.negativeProofs.length,0)},
 'F-D':()=>{const ev=e('C',{contradiction:'CONFIRMED_GLOBAL'});const x=record(ev);x.contradiction={evidenceId:ev.id,requirementId:'C',scope:'GLOBAL',confirmed:true,asOf:ctx.asOf,policyVersion:ctx.policyVersion,rationale:'synthetic incompatible assertion'};const r=adapted(base([q('B'),q('C',{nonIsolable:true})]),[record(e('B')),x]);expect(r.decision,'NONE',[],['B','C'],{B:'S',C:'C'})},
 'F-E':()=>expect(run(base([q('B'),q('C')],[e('B'),e('C',{contradiction:'CONFIRMED_LOCAL'})])),'PARTIAL',['B'],['C'],{B:'S',C:'C'}),
 'F-F':()=>{const c=[q('A',{kind:'COMPOSITE',indivisible:true}),q('X',{parentRequirementId:'A'}),q('Y',{parentRequirementId:'A'})];expect(run(base(c,[e('X')])),'NONE',[],['A'],{A:'U',X:'S',Y:'U'});expect(run(base([q('A',{dependencies:['missing']})])),'NONE',[],['A']);expect(run(base([q('A',{dependencies:['B']}),q('B',{dependencies:['A']})])),'NONE',[],['A','B']);expect(run(base([q('A')],[e('A',{compatibility:'INCOMPATIBLE'})])),'NONE',[],['A'],{A:'U'})},
 'F-G':()=>{for(const label of ['ENTAILMENT','NEUTRAL','CONTRADICTION','UNAVAILABLE']){const semantic=[{requirementId:'A',label,provenance:'synthetic',confirmed:false}];expect(run(base([q('A')],[],{semantic})),'NONE',[],['A'],{A:'U'});expect(run(base([q('A')],undefined,{semantic})),'FULL',['A'],[],{A:'S'})}},
 'F-H':()=>{for(const [states,agg,reused,residual,decision] of [[['E','E','E'],'ALL',['A','B','C'],[],'FULL'],[['E','I','I'],'SOME',['A'],['B','C'],'PARTIAL'],[['I','I','I'],'NONE',[],['A','B','C'],'NONE'],[['E','U','I'],'UNKNOWN',['A'],['B','C'],'PARTIAL']]){const domains=['JAVA','ANGULAR','MAINFRAME'];const reqs=['A','B','C'].map(id=>q(id));const specialists=domains.map((domainId,i)=>({id:domainId,domainId,qualification:'E',enablement:'E',availability:states[i],compatibility:'E'}));const routing=reqs.map((r,i)=>route(r.id,[alt(domains[i],{domainId:domains[i]})]));const r=run(base(reqs,undefined,{routing,registry:{version:'fixture-1',specialists}}));expect(r,decision,reused,residual);assert.equal(r.routingAggregate.aggregateEligibility,agg);assert.equal(r.routingAggregate.domainClass,'MIXED_DOMAIN')}},
 'F-I':()=>{const shared=e('A',{id:'shared',requirementIds:['A','B'],source:'TEXTUAL'});const foreign=e('A',{id:'foreign',workspaceId:'W-B'});const sharedRecord=record(shared,{requirementA:'synthetic fact A',requirementB:'synthetic fact B'});sharedRecord.links=sharedRecord.links.map(l=>({...l,justification:l.requirementId==='A'?'requirementA supports A':'requirementB supports B'}));const x=adapted(base(),[sharedRecord,structuredClone(sharedRecord),record(foreign)]);expect(x.decision,'FULL',['A','B'],[],{A:'S',B:'S'});assert.equal(x.snapshot.evidence.length,1);assert.equal(x.snapshot.links.length,2);assert.ok(!x.decision.trace.evidenceRefs.includes('foreign'));const r=run(base([q('A')],[e('A',{source:'TEXTUAL'})],{context:{...ctx,purpose:'EXECUTION'}}));expect(r,'NONE',[],['A'],{A:'U'})},
 'F-J':()=>{const r=run(base([q('A')],undefined,{context:{...ctx,workspaceId:'W-B'}}));assert.equal(r.status,'INVALID');expect(r,'NONE',[],[],{},'BLOCKED');assert.deepEqual(r.trace.requirementRefs,[]);expect(run(base([q('A')],[e('A',{workspaceId:'W-B',id:'foreign'}),e('A')])),'FULL',['A'],[],{A:'S'})},
 'F-K':()=>{for(const [action,auth,risk] of [[{kind:'INFORMATIONAL',classified:true},'NOT_GRANTED','LOW'],[{kind:'EXTERNAL_AUTHORITY',preconditionsSatisfied:true},'REVIEW_REQUIRED','REVIEW_REQUIRED'],[{kind:'PROHIBITED'},'BLOCKED','BLOCKED']]){const r=run(base(undefined,undefined,{action}));expect(r,'FULL',['A','B'],[],{},auth);assert.equal(r.sideEffectRisk,risk)}},
 'F-L':()=>{const requirements=[q('A'),q('B',{condition:'FALSE'}),q('C',{condition:'UNKNOWN'}),q('D',{kind:'PREFERENCE',priority:'PREFERENCE_OUT_OF_SCOPE',requested:false})];expect(run(base(requirements)),'PARTIAL',['A'],['C'],{A:'S',C:'U'});assert.deepEqual(run(base(requirements)).trace.requirementRefs,['A','C'])},
 'F-M':()=>{const input=base(undefined,undefined,{context:{...ctx,originalRequest:'SECRET_FIXTURE_CONTENT'}});const a=run(input);const reversed={...input,requirements:[...input.requirements].reverse(),evidence:[...input.evidence].reverse(),routing:[...input.routing].reverse()};const read=fs.readFileSync,now=Date.now;let calls=0;const fail=()=>{calls++;throw Error('SENTINEL')};try{fs.readFileSync=fail;Date.now=fail;assert.deepEqual(a,run(reversed));assert.equal(calls,0);assert.throws(()=>Date.now(),/SENTINEL/)}finally{fs.readFileSync=read;Date.now=now}assert.ok(!JSON.stringify(a.trace).includes('SECRET_FIXTURE_CONTENT'));expect(a,'FULL',['A','B'],[])},
};
let passed=0;for(const [id,f]of Object.entries(fixtures)){try{f();passed++;console.log(JSON.stringify({id,ok:true}))}catch(e){console.log(JSON.stringify({id,ok:false,error:e.message}))}}console.log(`FIXTURE_FAMILIES: ${passed}/${Object.keys(fixtures).length} PASS`);process.exitCode=passed===Object.keys(fixtures).length?0:1;

