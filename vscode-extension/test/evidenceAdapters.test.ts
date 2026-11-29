import test from 'node:test';
import assert from 'node:assert/strict';
import { InMemoryEvidenceAdapterRegistry, SyntheticEvidenceAdapter, createEvidenceSnapshot, evaluateWithEvidenceAdapters, syntheticRecord, type EvidenceSourceKind } from '../src/experimental/evidence/adapters.js';
import type { DecisionInput, Evidence } from '../src/experimental/decision-core/types.js';

const context = { workspaceId: 'W-A', authorizedWorkspaceIds: ['W-A'], asOf: '2026-11-19T12:00:00Z', policyVersion: 'r8-09-c.0.2' } as const;
const evidence = (id: string, workspaceId = 'W-A'): Evidence => ({ id, requirementIds: ['A'], workspaceId, source: 'FROZEN_FIXTURE', provenance: 'synthetic-adapter', integrity: 'VALID', compatibility: 'COMPATIBLE', eligible: 'ELIGIBLE', validity: 'VALID', sufficiency: 'COMPLETE' });
const input: DecisionInput = { context, requirements: [{ id: 'A', kind: 'ATOMIC', priority: 'MUST' }], evidence: [], routing: [{ requirementId: 'A', alternatives: [{ routeId: 'R', domainClass: 'SUPPORTED', qualification: 'E', enablement: 'E', availability: 'E', compatibility: 'E' }] }] };

test('all seven synthetic adapter source kinds produce a canonical immutable snapshot', () => {
  const kinds: readonly EvidenceSourceKind[] = ['LOCAL_MEMORY', 'WORKSPACE_ARTIFACT', 'SOURCE_CODE', 'TECHNICAL_EVIDENCE', 'TEST_EXECUTION', 'DOCUMENTATION', 'HUMAN_REVIEW'];
  const records = kinds.map((kind, index) => syntheticRecord(`adapter-${index}`, kind, evidence(`E-${index}`), { index, kind }));
  const snapshot = createEvidenceSnapshot({ workspaceId: 'W-A', asOf: context.asOf, policyVersion: context.policyVersion, requirementIds: ['A'] }, records);
  assert.equal(snapshot.evidence.length, 7);
  assert.equal(snapshot.provenance.length, 7);
  assert.equal(snapshot.assessments.every(item => item.admissible), true);
  assert.equal(snapshot.provenance.every(item => item.operational === false), true);
  assert.equal(Object.isFrozen(snapshot), true);
  assert.equal(Object.isFrozen(snapshot.evidence), true);
  assert.equal(Object.isFrozen(snapshot.provenance[0]), true);
  assert.equal(snapshot.snapshotId, createEvidenceSnapshot({ workspaceId: 'W-A', asOf: context.asOf, policyVersion: context.policyVersion, requirementIds: ['A'] }, [...records].reverse()).snapshotId);
});

test('adapter registry isolates workspaces and preserves deterministic adapter ordering', () => {
  const registry = new InMemoryEvidenceAdapterRegistry();
  registry.register(new SyntheticEvidenceAdapter('z-source', 'SOURCE_CODE', [syntheticRecord('z-source', 'SOURCE_CODE', evidence('E-Z'), 'z')]))
    .register(new SyntheticEvidenceAdapter('a-source', 'LOCAL_MEMORY', [syntheticRecord('a-source', 'LOCAL_MEMORY', evidence('E-A'), 'a'), syntheticRecord('foreign', 'LOCAL_MEMORY', evidence('E-F', 'W-B'), 'foreign')]));
  const records = registry.collect({ workspaceId: 'W-A', asOf: context.asOf, policyVersion: context.policyVersion, requirementIds: ['A'] });
  assert.deepEqual(records.map(item => item.evidence.id), ['E-A', 'E-Z']);
});

test('adapter integration feeds only the immutable synthetic snapshot into the pure decision engine', () => {
  const registry = new InMemoryEvidenceAdapterRegistry().register(new SyntheticEvidenceAdapter('local', 'LOCAL_MEMORY', [syntheticRecord('local', 'LOCAL_MEMORY', evidence('E-A'), { text: 'synthetic proof' })]));
  const result = evaluateWithEvidenceAdapters(input, registry);
  assert.equal(result.snapshot.evidence[0]?.payloadFingerprint?.startsWith('sha256:'), true);
  assert.equal(result.decision.publicDecision, 'FULL');
  assert.equal(result.decision.executionAuthorization, 'NOT_GRANTED');
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.snapshot), true);
});
