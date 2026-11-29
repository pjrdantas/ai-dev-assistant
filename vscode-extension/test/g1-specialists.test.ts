import assert from 'node:assert/strict';
import test from 'node:test';
import type { Evidence } from '../src/experimental/decision-core/types.js';
import { G1_SPECIALISTS } from '../src/experimental/g1/specialist.js';
import { buildG1Registry } from '../src/experimental/g1/registry.js';
import { G1_MANIFESTS } from '../src/experimental/g1/catalog.js';

const context = { workspaceId: 'W-G1', authorizedWorkspaceIds: ['W-G1'], asOf: '2026-11-20T12:00:00Z' } as const;
const evidence = (capabilityId: string): Evidence => ({
  id: `E-${capabilityId}`,
  requirementIds: ['R-1'],
  workspaceId: 'W-G1',
  source: 'OBSERVED',
  provenance: `synthetic-test|domain:qa|capability:${capabilityId}`,
  valid: true,
  integrity: 'VALID',
  compatibility: 'COMPATIBLE',
  eligible: 'ELIGIBLE',
  validity: 'VALID',
  sufficiency: 'COMPLETE',
});

test('all seven G1 specialists abstain without explicit evidence', () => {
  const registry = buildG1Registry([]);
  for (const specialist of G1_SPECIALISTS.values()) {
    const capabilityId = G1_MANIFESTS.find(manifest => manifest.domainId === specialist.domainId)!.capabilities[0]!.capabilityId;
    const result = specialist.assess({ context, requirements: [{ id: 'R-1' }], intake: [{ requirementId: 'R-1', capabilityIds: [capabilityId], classificationBasis: 'CONTEXTUAL' }], evidence: [], registry });
    assert.equal(result.capabilityAssessments[0]?.assessment, 'U');
    assert.ok(result.abstentions.includes(`R-1:${capabilityId}`));
  }
});

test('a qualified specialist accepts only explicitly linked admissible evidence', () => {
  const capabilityId = 'qa.strategy';
  const registry = buildG1Registry([{ capabilityId, qualification: 'QUALIFIED', qualificationEvidenceRefs: ['qualification:qa'], qualificationDatasetId: 'g1-qa-qualification', qualificationDatasetVersion: 'g1.1.0', qualificationPassRate: 1, qualificationProvenance: 'qualification:g1-qa-qualification|version:g1.1.0', enablement: 'ENABLED', availability: 'AVAILABLE' }]);
  const specialist = G1_SPECIALISTS.get('qa');
  assert.ok(specialist);
  const result = specialist.assess({ context, requirements: [{ id: 'R-1' }], intake: [{ requirementId: 'R-1', capabilityIds: [capabilityId], classificationBasis: 'CONTEXTUAL' }], evidence: [evidence(capabilityId)], registry });
  assert.deepEqual(result.capabilityAssessments[0], { requirementId: 'R-1', capabilityId, assessment: 'S', evidenceRefs: [`E-${capabilityId}`], reasonCodes: ['EVIDENCE_ADMISSIBLE'], limitations: [] });
});

test('evidence for another capability cannot be reused implicitly', () => {
  const capabilityId = 'qa.strategy';
  const registry = buildG1Registry([{ capabilityId, qualification: 'QUALIFIED', qualificationEvidenceRefs: ['qualification:qa'], qualificationDatasetId: 'g1-qa-qualification', qualificationDatasetVersion: 'g1.1.0', qualificationPassRate: 1, qualificationProvenance: 'qualification:g1-qa-qualification|version:g1.1.0', enablement: 'ENABLED', availability: 'AVAILABLE' }]);
  const specialist = G1_SPECIALISTS.get('qa');
  assert.ok(specialist);
  const result = specialist.assess({ context, requirements: [{ id: 'R-1' }], intake: [{ requirementId: 'R-1', capabilityIds: [capabilityId], classificationBasis: 'CONTEXTUAL' }], evidence: [evidence('qa.automation')], registry });
  assert.equal(result.capabilityAssessments[0]?.assessment, 'U');
  assert.ok(result.capabilityAssessments[0]?.reasonCodes.includes('INSUFFICIENT_EVIDENCE'));
});
