import type { IndependentHoldoutCase, ReferenceAssessment, ReferenceClassification } from './r8-05-b-independent-holdout.js';
import { r8_05_b_legacyScenarioFamilies } from './r8-05-b-independent-holdout.js';

export interface R805BValidationReport {
  readonly valid: boolean;
  readonly cases: number;
  readonly languages: Readonly<Record<string, number>>;
  readonly domains: Readonly<Record<string, number>>;
  readonly adversarialCases: number;
  readonly duplicateCaseIds: readonly string[];
  readonly duplicateRequirementIds: readonly string[];
  readonly duplicateRequestEvidencePairs: readonly string[];
  readonly nearDuplicateTemplatePairs: readonly string[];
  readonly duplicateScenarioFamilies: readonly string[];
  readonly reusedLegacyFamilies: readonly string[];
  readonly missingJustifications: readonly string[];
  readonly inconsistentClassifications: readonly string[];
  readonly uniformRequirementCount: boolean;
  readonly missingFullCoverage: boolean;
  readonly nonPendingReviewStatuses: readonly string[];
  readonly invalidAssessments: readonly string[];
  readonly ambiguousCases: readonly string[];
  readonly issues: readonly string[];
}

const normalize = (value: string): string => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const duplicates = (values: readonly string[]): string[] => [...new Set(values.filter((value, index) => values.indexOf(value) !== index))];
const tokens = (value: string): Set<string> => new Set(normalize(value).split(' ').filter((token) => token.length > 3));
const similarity = (left: Set<string>, right: Set<string>): number => {
  const intersection = [...left].filter((token) => right.has(token)).length;
  return intersection / Math.max(1, new Set([...left, ...right]).size);
};
const expectedFromAssessments = (items: readonly ReferenceAssessment[]): ReferenceClassification => {
  if (items.length > 0 && items.every((item) => item === 'SATISFIED')) return 'FULL';
  if (items.length > 0 && items.every((item) => item === 'UNKNOWN')) return 'NONE';
  return 'PARTIAL';
};

/** Structural and metadata checks only; this cannot prove semantic independence. */
export function validateR805BHoldout(cases: readonly IndependentHoldoutCase[]): R805BValidationReport {
  const caseIds = cases.map((item) => item.caseId);
  const requirementIds = cases.flatMap((item) => item.requirements.map((requirement) => requirement.id));
  const pairs = cases.map((item) => `${normalize(item.request)}\u0000${normalize(item.evidence)}`);
  const families = cases.map((item) => item.scenarioFamily);
  const duplicateCaseIds = duplicates(caseIds);
  const duplicateRequirementIds = duplicates(requirementIds);
  const duplicateRequestEvidencePairs = duplicates(pairs);
  const nearDuplicateTemplatePairs: string[] = [];
  for (let left = 0; left < cases.length; left += 1) {
    for (let right = left + 1; right < cases.length; right += 1) {
      const leftCase = cases[left]!;
      const rightCase = cases[right]!;
      const requestSimilarity = similarity(tokens(leftCase.request), tokens(rightCase.request));
      const evidenceSimilarity = similarity(tokens(leftCase.evidence), tokens(rightCase.evidence));
      if (requestSimilarity >= 0.82 && evidenceSimilarity >= 0.82) nearDuplicateTemplatePairs.push(`${leftCase.caseId}~${rightCase.caseId}`);
    }
  }
  const duplicateScenarioFamilies = duplicates(families);
  const reusedLegacyFamilies = [...new Set(families.filter((family) => r8_05_b_legacyScenarioFamilies.has(family)))];
  const missingJustifications = cases.flatMap((item) => [
    ...(item.justification.trim() ? [] : [item.caseId]),
    ...item.requirements.filter((requirement) => !requirement.justification.trim()).map((requirement) => requirement.id),
  ]);
  const allowed: readonly ReferenceAssessment[] = ['SATISFIED', 'MISSING', 'CONTRADICTED', 'UNKNOWN'];
  const invalidAssessments = cases.flatMap((item) => item.requirements.filter((requirement) => !allowed.includes(requirement.assessment)).map((requirement) => requirement.id));
  const inconsistentClassifications = cases.filter((item) => expectedFromAssessments(item.requirements.map((requirement) => requirement.assessment)) !== item.expectedClassification).map((item) => item.caseId);
  const requirementCounts = cases.map((item) => item.requirements.length);
  const uniformRequirementCount = new Set(requirementCounts).size === 1;
  const missingFullCoverage = !cases.some((item) => item.expectedClassification === 'FULL') || !cases.some((item) => item.requirements.every((requirement) => requirement.assessment === 'SATISFIED'));
  const nonPendingReviewStatuses = cases.filter((item) => item.reviewStatus !== 'PENDING').map((item) => item.caseId);
  const ambiguousCases = cases.filter((item) => item.requirements.some((requirement) => requirement.assessment === 'UNKNOWN') || item.humanReviewRequired).map((item) => item.caseId);
  const languages = Object.fromEntries([...new Set(cases.map((item) => item.language))].map((language) => [language, cases.filter((item) => item.language === language).length]));
  const domains = Object.fromEntries([...new Set(cases.map((item) => item.domain))].map((domain) => [domain, cases.filter((item) => item.domain === domain).length]));
  const adversarialCases = cases.filter((item) => item.adversarial).length;
  const issues: string[] = [];
  if (cases.length !== 100) issues.push(`expected 100 cases, got ${cases.length}`);
  if (languages.pt !== 50 || languages.en !== 50) issues.push('language distribution is not 50 pt / 50 en');
  if (adversarialCases < 20) issues.push(`adversarial distribution is below 20 cases: ${adversarialCases}`);
  if (duplicateCaseIds.length) issues.push('duplicate case IDs');
  if (duplicateRequirementIds.length) issues.push('duplicate requirement IDs');
  if (duplicateRequestEvidencePairs.length) issues.push('identical request/evidence pairs');
  if (nearDuplicateTemplatePairs.length) issues.push('near-identical request/evidence templates');
  if (duplicateScenarioFamilies.length) issues.push('repeated scenario-family metadata');
  if (reusedLegacyFamilies.length) issues.push('scenario families reused from legacy datasets');
  if (missingJustifications.length) issues.push('missing human-readable justifications');
  if (invalidAssessments.length) issues.push('invalid requirement assessment labels');
  if (inconsistentClassifications.length) issues.push('inconsistent aggregate classifications');
  if (uniformRequirementCount) issues.push('all cases have the same requirement count');
  if (missingFullCoverage) issues.push('FULL coverage is absent');
  if (nonPendingReviewStatuses.length) issues.push('review status is not PENDING');
  return { valid: issues.length === 0, cases: cases.length, languages, domains, adversarialCases, duplicateCaseIds, duplicateRequirementIds, duplicateRequestEvidencePairs, nearDuplicateTemplatePairs, duplicateScenarioFamilies, reusedLegacyFamilies, missingJustifications, inconsistentClassifications, invalidAssessments, ambiguousCases, uniformRequirementCount, missingFullCoverage, nonPendingReviewStatuses, issues };
}
