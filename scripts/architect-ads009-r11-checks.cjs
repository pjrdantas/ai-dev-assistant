'use strict';
// Targeted synthetic checks for DEBT-C01/C03/C04. No classifier or real source claims.
const assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(process.argv[2]);const {evaluateDecision:run}=require(path.join(root,'decision-core/engine.js'));
const {syntheticRecord,createEvidenceSnapshot,evaluateWithEvidenceAdapters,SyntheticEvidenceAdapter,InMemoryEvidenceAdapterRegistry}=require(path.join(root,'evidence/adapters.js'));
const ctx={workspaceId:'W-A',authorizedWorkspaceIds:['W-A','W-C'],asOf:'2026-11-19T12:00:00Z',policyVersion:'r8-09-c.0.2',purpose:'INFORMATIONAL'};
const q=(id,more={})=>({id,kind:'ATOMIC',priority:'MUST',...more});
const e=(id,more={})=>({id:'E-'+id,requirementIds:[id],workspaceId:'W-A',source:'FROZEN_FIXTURE',provenance:'synthetic',integrity:'VALID',compatibility:'COMPATIBLE',eligible:'ELIGIBLE',validity:'VALID',sufficiency:'COMPLETE',...more});
const route=(id,more={})=>({requirementId:id,alternatives:[{routeId:'R-'+id,domainId:'JAVA',domainClass:'SUPPORTED',qualification:'E',enablement:'E',availability:'E',compatibility:'E'}],...more});
const base=(reqs=[q('A')],evidence=reqs.map(r=>e(r.id)),more={})=>({context:ctx,requirements:reqs,evidence,routing:reqs.map(r=>route(r.id)),action:{kind:'INFORMATIONAL',classified:true},...more});
const record=(ev,content={fact:'synthetic'})=>syntheticRecord('local','LOCAL_MEMORY',ev,content);
const policy={policyVersion:ctx.policyVersion,asOf:ctx.asOf,allowedSources:['LOCAL_MEMORY'],deterministicOnly:true,negativeSearchPlans:[{requirementId:'A',sourceIds:['S1','S2'],scope:'A/criterion-v1',absenceCriterion:'no exact synthetic record'}]};
const negative={...record(e('A',{sufficiency:'NEGATIVE_PROOF_COMPLETE',searchCompleteness:'COMPLETE'})),negativeProof:{evidenceId:'E-A',requirementId:'A',searchCompleteness:'COMPLETE',sufficient:true,authorizedSources:['S1','S2'],searchedSources:['S1','S2'],scope:'A/criterion-v1',absenceCriterion:'no exact synthetic record',asOf:ctx.asOf,policyVersion:ctx.policyVersion}};
const adapted=(records,input=base(),p=policy)=>evaluateWithEvidenceAdapters({...input,evidence:[]},new InMemoryEvidenceAdapterRegistry().register(new SyntheticEvidenceAdapter('local','LOCAL_MEMORY',records)),p);
const cov=(r,id='A')=>r.decision.requirementAssessments.find(x=>x.requirementId===id)?.coverage;
const changeProof=patch=>({...negative,negativeProof:{...negative.negativeProof,...patch}});
const shared=record(e('A',{id:'SHARED',requirementIds:['A','B']}),{factA:'synthetic A',factB:'synthetic B'});
const linked={...shared,links:shared.links.map(l=>({...l,justification:l.requirementId==='A'?'factA supports A':'factB supports B'}))};
const raw=(text,basis)=>base(undefined,[],{context:{...ctx,originalRequest:text},routing:[route('A',basis===undefined?{}:{classificationBasis:basis})]});
const checks={
 'E01-empty-scope-permutation':()=>{const x=base([q('A',{condition:'FALSE'}),q('B',{condition:'FALSE'})]);const y={...x,context:{...ctx,authorizedWorkspaceIds:[...ctx.authorizedWorkspaceIds].reverse()},requirements:[...x.requirements].reverse(),evidence:[...x.evidence].reverse(),routing:[...x.routing].reverse()};assert.deepEqual(run(x),run(y));},
 'E02-empty-snapshot-identity':()=>{const x=base([q('A',{condition:'FALSE'})]);const y={...x,registry:{version:'new',specialists:[]}};assert.notEqual(run(x).decisionId,run(y).decisionId);},
 'E03-conflicting-id-permutation':()=>{const x=base(undefined,[e('A',{payloadFingerprint:'one'}),e('A',{payloadFingerprint:'two'})]);const y={...x,evidence:[...x.evidence].reverse()};assert.equal(run(x).publicDecision,'NONE');assert.deepEqual(run(x),run(y));},
 'E04-sha256-decision-identity':()=>assert.match(run(base()).decisionId,/^dec-sha256-[a-f0-9]{64}$/),
 'E05-complete-authorized-negative-proof':()=>assert.equal(cov(adapted([negative])),'M'),
 'E06-self-declared-search-sources-not-authority':()=>assert.equal(cov(adapted([negative],base(),{...policy,negativeSearchPlans:undefined})),'U'),
 'E07-truncated-authorized-source-set':()=>assert.equal(cov(adapted([changeProof({authorizedSources:['S1'],searchedSources:['S1']})])),'U'),
 'E08-unrelated-search-scope':()=>assert.equal(cov(adapted([changeProof({scope:'unrelated'})])),'U'),
 'E09-unrelated-absence-criterion':()=>assert.equal(cov(adapted([changeProof({absenceCriterion:'unrelated'})])),'U'),
 'E10-policy-proof-canonical-permutation':()=>{const a=adapted([negative]);const b=adapted([changeProof({authorizedSources:['S2','S1'],searchedSources:['S2','S1']})],base(),{...policy,negativeSearchPlans:[{...policy.negativeSearchPlans[0],sourceIds:['S2','S1']}]});assert.deepEqual(a,b);},
 'E11-policy-plan-digest-bound':()=>{const a=adapted([negative]);const b=adapted([negative],base(),{...policy,negativeSearchPlans:[{...policy.negativeSearchPlans[0],sourceIds:['S1','S2','S3']}]});assert.notEqual(a.snapshot.snapshotId,b.snapshot.snapshotId);assert.notEqual(a.decision.trace.snapshotRefs.policySnapshotId,b.decision.trace.snapshotRefs.policySnapshotId);assert.equal(cov(b),'U');},
 'E12-multilink-distinct-justification':()=>{const r=adapted([linked],base([q('A'),q('B')]));assert.equal(r.decision.publicDecision,'FULL');assert.equal(r.snapshot.links.length,2);},
 'E13-multilink-no-justification':()=>assert.equal(adapted([shared],base([q('A'),q('B')])).decision.publicDecision,'NONE'),
 'E14-multilink-repeated-justification':()=>assert.equal(adapted([{...linked,links:linked.links.map(l=>({...l,justification:'same claim'}))}],base([q('A'),q('B')])).decision.publicDecision,'NONE'),
 'E15-raw-intent-missing-assessment-abstains':()=>{const r=adapted([record(e('A'))],raw('Java: viagem à ilha, não programação'));assert.equal(r.decision.publicDecision,'NONE');assert.equal(r.decision.routing[0].selectionEligible,false);assert.ok(r.decision.reasonCodes.includes('AMBIGUOUS_INTENT'));},
 'E16-raw-keyword-only-abstains':()=>assert.equal(adapted([record(e('A'))],raw('Java: viagem à ilha','KEYWORD_ONLY')).decision.publicDecision,'NONE'),
 'E17-explicit-synthetic-contextual-intent':()=>assert.equal(adapted([record(e('A'))],raw('Implementar uma classe Java','CONTEXTUAL')).decision.publicDecision,'FULL'),
 'E18-no-route-no-raw-classifier':()=>{const r=adapted([record(e('A'))],{...raw('Implementar classe Java'),routing:[]});assert.equal(r.decision.publicDecision,'NONE');assert.deepEqual(r.decision.routingAggregate.primaryDomainIds,[]);},
};
let passed=0;for(const [id,check]of Object.entries(checks)){try{check();passed++;console.log(JSON.stringify({id,ok:true}));}catch(err){console.log(JSON.stringify({id,ok:false,error:err.message}));}}console.log(`ADS009_R11_CHECKS: ${passed}/${Object.keys(checks).length} PASS`);process.exitCode=passed===Object.keys(checks).length?0:1;

