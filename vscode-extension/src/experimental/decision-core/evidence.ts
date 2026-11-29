import { rc, uniqueCodes } from './catalog.js';
import { canonicalize } from './canonical.js';
import type { Evidence, Requirement, RequirementResult, SemanticAssessment } from './types.js';

type Purpose = string | undefined;

function isAdmissible(item: Evidence): boolean {
  const integrity = item.integrity;
  const compatibility = item.compatibility;
  const eligible = item.eligible;
  return item.source !== 'NLI' && item.valid !== false &&
    typeof item.provenance === 'string' && item.provenance.length > 0 &&
    integrity === 'VALID' && compatibility === 'COMPATIBLE' && eligible === 'ELIGIBLE' && item.validity === 'VALID';
}

export function adjudicateEvidence(
  requirement: Requirement,
  all: readonly Evidence[],
  workspaceId: string,
  semantic: readonly SemanticAssessment[] = [],
  requestPurpose?: Purpose,
): RequirementResult {
  const linked = all.filter(item => item.requirementIds.includes(requirement.id));
  const reasons: string[] = [];
  const limitations: string[] = [];
  const seen = new Map<string, Evidence>();
  const seenKeys = new Map<string, string>();
  // Validate evidence identity across the authorized workspace before selecting
  // per-requirement links. Otherwise one conflicting ID can satisfy two units.
  const identityKeys = new Map<string, string>();
  const conflictingIds = new Set<string>();
  const evidenceKey = (item: Evidence): string => JSON.stringify(canonicalize({ ...item, requirementIds: [...item.requirementIds].sort() }));
  for (const item of all) {
    if (item.workspaceId !== workspaceId) continue;
    const key = evidenceKey(item);
    const previous = identityKeys.get(item.id);
    if (previous !== undefined && previous !== key) conflictingIds.add(item.id);
    else identityKeys.set(item.id, key);
  }
  let payloadConflict = false;

  for (const item of linked) {
    if (item.workspaceId !== workspaceId) {
      reasons.push(rc('FOREIGN_EVIDENCE_REJECTED'));
      continue;
    }
    if (conflictingIds.has(item.id)) { payloadConflict = true; continue; }
    if (item.compatibility === 'INCOMPATIBLE' || item.compatibility === 'I') reasons.push(rc('INCOMPATIBLE_VERSION'));
    const previous = seen.get(item.id);
    const itemKey = evidenceKey(item);
    if (previous) {
      if (seenKeys.get(item.id) !== itemKey) payloadConflict = true;
      else reasons.push(rc('DUPLICATE_EVIDENCE_IGNORED'));
      continue;
    }
    seen.set(item.id, item);
    seenKeys.set(item.id, itemKey);
  }

  const candidates = [...seen.values()];
  const admissible = candidates.filter(isAdmissible);
  // A rejected candidate remains visible as a diagnostic, without defeating a
  // separate admissible sufficient proof (ADS006-18).
  if (admissible.length !== candidates.length) reasons.push(rc('INSUFFICIENT_EVIDENCE'));
  const evidenceRefs = admissible.map(item => item.id).sort();
  if (payloadConflict) {
    reasons.push(rc('INSUFFICIENT_EVIDENCE'));
    return result('U', false, 'INCOMPATIBLE', ['CONFLICTING_EVIDENCE_PAYLOAD']);
  }

  for (const semanticItem of semantic.filter(item => item.requirementId === requirement.id)) {
    if (!semanticItem.provenance) reasons.push(rc('NLI_PROVENANCE_REJECTED'));
    else if (semanticItem.confidenceClass === 'LOW' || semanticItem.confidenceClass === 'UNKNOWN') reasons.push(rc('NLI_NOT_DECISIVE'));
    else if (semanticItem.label === 'NEUTRAL') reasons.push(rc('NLI_NEUTRAL'));
    else if (semanticItem.label === 'UNAVAILABLE') reasons.push(rc('NLI_UNAVAILABLE_ABSTAIN'));
    else if (semanticItem.label === 'CONTRADICTION' && !semanticItem.confirmed) reasons.push(rc('NLI_CONTRADICTION_REVIEW'));
    else if (semanticItem.label === 'ENTAILMENT') reasons.push(rc('NLI_NOT_DECISIVE'));
  }

  const confirmedGlobal = admissible.find(item => item.contradiction === 'CONFIRMED_GLOBAL');
  const confirmedLocal = admissible.find(item => item.contradiction === 'CONFIRMED_LOCAL');
  if (confirmedGlobal || confirmedLocal) {
    reasons.push(confirmedGlobal ? rc('CRITICAL_CONTRADICTION') : rc('LOCALIZED_CONTRADICTION'), rc('REQUIRED_CONTRADICTED'));
    return result('C', false, 'CLOSED');
  }

  const completeNegative = admissible.some(item => item.sufficiency === 'NEGATIVE_PROOF_COMPLETE' && item.searchCompleteness === 'COMPLETE');
  // Concurrent sufficient positive and complete negative claims, for the same
  // adjudicated requirement, need contextual confirmation. Never pick by order.
  const positiveClaim = admissible.some(item => item.sufficiency === 'COMPLETE');
  if (completeNegative && positiveClaim) {
    reasons.push(rc('INSUFFICIENT_EVIDENCE'));
    return result('U', false, 'INCOMPATIBLE', ['POSITIVE_NEGATIVE_CONFLICT_REQUIRES_CONTEXTUAL_CONFIRMATION']);
  }
  if (completeNegative) {
    reasons.push(rc('REQUIRED_MISSING'), rc('NEGATIVE_PROOF_REQUIRED'));
    return result('M', false, 'CLOSED');
  }

  const sufficient = admissible.filter(item => item.sufficiency === 'COMPLETE');
  const executionRequested = requestPurpose === 'EXECUTION' || requirement.priority === 'MUST' && admissible.some(item => item.purpose === 'EXECUTION');
  const executionObserved = sufficient.some(item => item.executionObserved === true && item.source === 'OBSERVED' && item.purpose === 'EXECUTION');
  const textualOnly = sufficient.some(item => item.source === 'TEXTUAL');
  if (textualOnly) {
    reasons.push(rc('TEXTUAL_ONLY'));
    if (executionRequested && !executionObserved) {
      limitations.push('TEXTUAL_ONLY_DOES_NOT_PROVE_EXECUTION');
      reasons.push(rc('REQUIRED_UNKNOWN'), rc('INSUFFICIENT_EVIDENCE'));
      return result('U', false, 'CLOSED');
    }
  }

  if (executionRequested && !executionObserved) {
    reasons.push(rc('REQUIRED_UNKNOWN'), rc('INSUFFICIENT_EVIDENCE'));
    return result('U', false, 'CLOSED', ['EXECUTION_NOT_OBSERVED']);
  }
  if (sufficient.length === 0) {
    reasons.push(admissible.some(item => item.searchCompleteness === 'INCOMPLETE') ? rc('ABSENCE_NOT_PROVEN') : rc('REQUIRED_UNKNOWN'), rc('INSUFFICIENT_EVIDENCE'));
    return result('U', false, 'CLOSED');
  }

  if (linked.length > 0) reasons.push(rc('EVIDENCE_LINK_EXPLICIT'));
  if (requirement.reuseAllowed === false) {
    limitations.push('REUSE_DISABLED_BY_SNAPSHOT');
    return result('S', false, 'CLOSED');
  }
  return result('S', true, 'CLOSED');

  function result(
    coverage: RequirementResult['coverage'],
    safe: boolean,
    dependencyStatus: RequirementResult['dependencyStatus'],
    extraLimitations: readonly string[] = [],
  ): RequirementResult {
    return {
      requirementId: requirement.id,
      coverage,
      evidenceRefs,
      residual: !safe,
      safe,
      dependencyStatus,
      reasonCodes: uniqueCodes(reasons),
      limitations: [...limitations, ...extraLimitations],
    };
  }
}
