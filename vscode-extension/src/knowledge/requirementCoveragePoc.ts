/**
 * R8-01 offline experiment. This module is deliberately not imported by the
 * production resolver. It measures evidence coverage; it does not claim to
 * understand arbitrary natural language.
 */

export type RequirementStatus = 'SATISFIED' | 'MISSING' | 'CONTRADICTED' | 'UNKNOWN';
export type RequirementPolarity = 'MUST' | 'MUST_NOT' | 'SHOULD';

export interface ExtractedRequirement {
  readonly id: string;
  readonly text: string;
  readonly mandatory: boolean;
  readonly polarity: RequirementPolarity;
  readonly terms: readonly string[];
}

export interface EvidenceMatch {
  readonly requirementId: string;
  readonly status: RequirementStatus;
  readonly evidence: readonly string[];
  readonly reason: string;
  readonly conditionalContext?: string;
}

export interface RequirementCoverage {
  readonly requirements: readonly ExtractedRequirement[];
  readonly assessments: readonly EvidenceMatch[];
  readonly classification: 'FULL' | 'PARTIAL' | 'NONE';
  readonly mandatoryCoverage: number;
  readonly unsupportedMandatory: boolean;
}

const STOP_WORDS = new Set([
  'a', 'as', 'ao', 'aos', 'com', 'da', 'das', 'de', 'do', 'dos', 'e', 'em', 'for',
  'na', 'nas', 'no', 'nos', 'o', 'os', 'para', 'por', 'que', 'sem', 'the', 'and',
  'for', 'from', 'into', 'must', 'should', 'shall', 'this', 'that', 'with', 'only',
  'not', 'não', 'nao', 'all', 'any', 'are', 'has', 'have', 'will', 'be', 'use', 'using', 'uma',
  'um', 'uma', 'um', 'deve', 'devem', 'deverá', 'obrigatório', 'obrigatoriamente',
  'explique', 'explicar', 'como', 'amadurecer', 'implemente', 'implementar',
  'crie', 'criar', 'adicione', 'adicionar', 'inclua', 'incluir', 'documente',
  'documentar', 'analise', 'analisar', 'resolva', 'resolver', 'configure',
  'configurar', 'publique', 'publicar', 'consuma', 'consumir', 'retorne',
  'retornar', 'faça', 'faca', 'fazer', 'lance', 'função', 'funcao', 'método',
  'metodo', 'implementação', 'implementacao',
]);

/** Extracts explicit clauses without a domain vocabulary or model call. */
export function extractRequirements(request: string): readonly ExtractedRequirement[] {
  const units = splitClauses(request);
  return units.map((text, index) => {
    const lower = normalizeDetectionText(text);
    const mustNot = /\b(?:nao|never|must not|do not|don't|sem|proib|prohibition|nao pode)\b/u.test(lower);
    const explicitMandatory = hasMandatoryLanguage(lower);
    const polarity: RequirementPolarity = mustNot ? 'MUST_NOT' : explicitMandatory ? 'MUST' : 'SHOULD';
    return { id: `r${index + 1}`, text, mandatory: explicitMandatory || mustNot, polarity, terms: contentTerms(text) };
  }).filter((requirement) => requirement.terms.length > 0);
}

/** Compares extracted requirements to a stored solution using only local text evidence. */
export function evaluateRequirementCoverage(request: string, solution: string): RequirementCoverage {
  const requirements = extractRequirements(request);
  const evidence = splitClauses(solution);
  const initialAssessments = requirements.map((requirement) => assess(requirement, evidence));
  const hasCoveredRequirement = initialAssessments.some((assessment) =>
    assessment.status === 'SATISFIED' || assessment.status === 'CONTRADICTED');
  // In a multi-clause solution, an otherwise covered clause with no direct
  // evidence is unresolved rather than wholly absent. Keep MISSING for the
  // single-clause/no-evidence case so absence remains distinguishable.
  const assessments = initialAssessments.map((assessment) =>
    assessment.status === 'MISSING' && requirements.length > 1 && hasCoveredRequirement
      ? { ...assessment, status: 'UNKNOWN' as const, reason: 'clause is not evidenced although other requirements have usable evidence' }
      : assessment);
  const mandatory = assessments.filter((assessment) => requirements.find((r) => r.id === assessment.requirementId)?.mandatory);
  const supported = mandatory.filter((assessment) => assessment.status === 'SATISFIED').length;
  const unsupportedMandatory = mandatory.some((assessment) => assessment.status !== 'SATISFIED');
  const mandatoryCoverage = mandatory.length === 0 ? 0 : supported / mandatory.length;
  const hasUsableEvidence = assessments.some((assessment) => assessment.status === 'SATISFIED'
    || assessment.status === 'CONTRADICTED');
  const hasReusableEvidence = assessments.some((assessment) => {
    if (assessment.status !== 'UNKNOWN' || assessment.evidence.length === 0) return false;
    const requirement = requirements.find((candidate) => candidate.id === assessment.requirementId);
    return requirement !== undefined && assessment.evidence.some((line) => hasSpecificAnchor(line, requirement.text));
  });
  const unresolvedRestriction = assessments.some((assessment) => assessment.status === 'UNKNOWN'
    && requirements.find((requirement) => requirement.id === assessment.requirementId)?.polarity === 'MUST_NOT');
  const allRequirementsSatisfied = assessments.length > 0 && assessments.every((assessment) => assessment.status === 'SATISFIED');
  const hasContradiction = assessments.some((assessment) => assessment.status === 'CONTRADICTED');
  const classification = allRequirementsSatisfied && !hasContradiction
    ? 'FULL'
    : hasUsableEvidence || hasReusableEvidence || unresolvedRestriction ? 'PARTIAL' : 'NONE';
  return { requirements, assessments, classification, mandatoryCoverage, unsupportedMandatory };
}

function assess(requirement: ExtractedRequirement, evidence: readonly string[]): EvidenceMatch {
  const relevant = evidence.filter((line) => overlap(requirement.terms, contentTerms(line)) > 0);
  const aggregate = overlap(requirement.terms, contentTerms(evidence.join(' ')));
  const matching = aggregate >= minimumOverlap(requirement.terms)
    ? relevant
    : evidence.filter((line) => overlap(requirement.terms, contentTerms(line)) >= minimumOverlap(requirement.terms));
  const relevantText = relevant.join(' ').toLocaleLowerCase('pt-BR');
  if (requirement.polarity === 'MUST_NOT' && relevant.length > 0
    && !/\b(?:não|nao|never|must not|do not|don't|sem|nenhum|nenhuma|jamais|nunca|proib|rejeit|reject|avoid)\b/u.test(relevantText)) {
    return { requirementId: requirement.id, status: 'CONTRADICTED', evidence: relevant, reason: 'solution contains the prohibited concept without negation' };
  }
  if (relevant.length > 0 && hasExplicitConflict(requirement.text, relevantText)) {
    return { requirementId: requirement.id, status: 'CONTRADICTED', evidence: relevant, reason: 'solution contains an explicit lexical conflict with the clause' };
  }
  const joined = matching.join(' ').toLocaleLowerCase('pt-BR');
  if (matching.length === 0) {
    const uncertainLines = evidence.filter((line) => /\b(?:não\s+(?:foi\s+)?(?:informad[oa]|indicad[oa]|especificad[oa])|nao\s+(?:foi\s+)?(?:informad[oa]|indicad[oa]|especificad[oa])|sem\s+(?:indicação|indicacao|informação|informacao|especificação|especificacao)|unknown|unclear|não\s+é\s+possível|nao\s+e\s+possivel)\b/u.test(line.toLocaleLowerCase('pt-BR')));
    const uncertain = uncertainLines.length > 0;
    if (uncertain) {
      return { requirementId: requirement.id, status: 'UNKNOWN', evidence: uncertainLines, reason: 'solution explicitly leaves the point indeterminate' };
    }
    if (requirement.polarity === 'MUST_NOT') {
      return { requirementId: requirement.id, status: 'UNKNOWN', evidence: [], reason: 'solution does not establish compliance with the prohibition' };
    }
    if (relevant.length > 0) {
      return {
        requirementId: requirement.id,
        status: 'UNKNOWN',
        evidence: relevant,
        reason: conditionalContext(requirement.text, evidence.join(' ')) ?? 'relevant lexical evidence is incomplete for the clause',
        ...(conditionalContext(requirement.text, evidence.join(' ')) === undefined ? {} : { conditionalContext: conditionalContext(requirement.text, evidence.join(' ')) }),
      };
    }
    if (requirement.polarity === 'SHOULD') {
      return { requirementId: requirement.id, status: 'UNKNOWN', evidence, reason: 'solution contains content but does not establish this optional clause' };
    }
    return { requirementId: requirement.id, status: 'MISSING', evidence: [], reason: 'requirement is absent from substantive solution text' };
  }
  const negated = /\b(?:não|nao|never|must not|do not|don't|sem|nenhum|nenhuma|jamais|nunca|proib|rejeit|reject|avoid)\b/u.test(joined);
  if (requirement.polarity === 'MUST_NOT') {
    return { requirementId: requirement.id, status: negated ? 'SATISFIED' : 'CONTRADICTED', evidence: matching, reason: negated ? 'prohibition is explicitly preserved' : 'solution contains the prohibited concept without negation' };
  }
  if (negated) return { requirementId: requirement.id, status: 'CONTRADICTED', evidence: matching, reason: 'supporting concept is negated in the solution' };
  if (hasExplicitConflict(requirement.text, joined)) {
    return { requirementId: requirement.id, status: 'CONTRADICTED', evidence: matching, reason: 'solution contains an explicit lexical conflict with the clause' };
  }
  if (overlap(requirement.terms, contentTerms(matching.join(' '))) >= minimumOverlap(requirement.terms)) {
    return { requirementId: requirement.id, status: 'SATISFIED', evidence: matching, reason: 'observable lexical evidence covers the clause' };
  }
  const context = conditionalContext(requirement.text, evidence.join(' '));
  return { requirementId: requirement.id, status: 'UNKNOWN', evidence: matching, reason: context ?? 'partial lexical overlap is insufficient evidence', ...(context === undefined ? {} : { conditionalContext: context }) };
}

function splitClauses(value: string): readonly string[] {
  return value.split(/(?:\r?\n+|(?<=[.!?;])\s+|\s+[•*-]\s+)/u)
    .flatMap((part) => part.split(/\s+(?:e|and)\s+/iu))
    .map((part) => part.replace(/```[a-z]*|```/giu, ' ').replace(/^[\s\d.)-]+/u, '').trim())
    .filter((part) => part.length >= 8);
}

function contentTerms(value: string): readonly string[] {
  return [...new Set(value.toLocaleLowerCase('pt-BR').normalize('NFKC').match(/[a-záàâãéêíóôõúüç][a-záàâãéêíóôõúüç0-9_$.-]{2,}/giu) ?? [])]
    .map((term) => term.replace(/[._$-]+$/u, ''))
    .filter((term) => !STOP_WORDS.has(term) && !/^\d+$/.test(term));
}

function normalizeDetectionText(value: string): string {
  return value.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/gu, '');
}

function hasMandatoryLanguage(value: string): boolean {
  return /\b(?:must|shall|required|obrigat\p{L}*|deve\p{L}*|never|nao\s+pode|must\s+not|do\s+not|proib\p{L}*)\b/u.test(value);
}

function hasSpecificAnchor(evidence: string, request: string): boolean {
  if (/\b(?:nao\s+(?:foi\s+)?(?:informad[oa]|indicad[oa]|especificad[oa])|sem\s+(?:indicacao|informacao|especificacao)|unknown|unclear)\b/u.test(normalizeDetectionText(evidence))) {
    return false;
  }
  const requestTerms = contentTerms(request);
  const evidenceTerms = contentTerms(evidence);
  const shared = requestTerms.filter((term) => evidenceTerms.some((candidate) => relatedTerms(term, candidate)));
  const substantiveSharedTerm = shared.some((term) => term.length >= 5);
  const structuralEvidence = /\b(?:def|class|interface|test|teste|endpoint|route|rota)\b/u.test(normalizeDetectionText(evidence));
  const structuralRequest = /\b(?:funcao|function|metodo|method|typing|teste|testes|implement)\b/u.test(normalizeDetectionText(request));
  return shared.some((term) => /(?:^\/|\d|\$|_|-|[a-z]{2,}\.)/u.test(term))
    || substantiveSharedTerm
    || structuralEvidence && structuralRequest;
}

function conditionalContext(requirement: string, evidence: string): string | undefined {
  const requestHasConditionalInput = /\b(?:inval\p{L}*|valid\p{L}*|sem\s+token|without\s+token|sucesso|successful)\b/iu.test(requirement);
  const evidenceHasDifferentOutcome = /\b(?:20[01]|4(?:00|01|03|04|22)|500)\b/u.test(evidence);
  if (requestHasConditionalInput && evidenceHasDifferentOutcome) {
    return 'evidence covers a conditional outcome incompletely; a different condition/status is not treated as contradiction';
  }
  return undefined;
}

function overlap(left: readonly string[], right: readonly string[]): number {
  return left.filter((term) => right.some((candidate) => relatedTerms(term, candidate))).length;
}

function minimumOverlap(terms: readonly string[]): number {
  return terms.length <= 2 ? terms.length : Math.max(2, Math.ceil(terms.length * 0.5));
}

function relatedTerms(left: string, right: string): boolean {
  if (left === right) return true;
  const normalizedLeft = stripCommonInflection(left);
  const normalizedRight = stripCommonInflection(right);
  if (normalizedLeft === normalizedRight) return true;
  const common = commonPrefixLength(normalizedLeft, normalizedRight);
  return Math.min(normalizedLeft.length, normalizedRight.length) >= 4 && common >= Math.max(4, Math.max(normalizedLeft.length, normalizedRight.length) - 2);
}

function stripCommonInflection(term: string): string {
  const withoutAccent = term.normalize('NFD').replace(/[\u0300-\u036f]/gu, '');
  return withoutAccent
    .replace(/(?:mente|amentos?|imentos?|acoes|coes|ções|ados?|adas?|idos?|idas?)$/u, '')
    .replace(/(?:es|os|as|s)$/u, '');
}

function commonPrefixLength(left: string, right: string): number {
  let index = 0;
  while (index < left.length && index < right.length && left[index] === right[index]) index += 1;
  return index;
}

function hasExplicitConflict(requirement: string, evidence: string): boolean {
  const request = requirement.toLocaleLowerCase('pt-BR');
  return (/(?:rejeit|recus|bloque)/u.test(request) && /(?:aceit|permite)/u.test(evidence))
    || (/(?:exigir|autentic|token)/u.test(request) && /(?:públic|public|sem autentica)/u.test(evidence))
    || (/(?:pura|sem dependências|sem dependencias)/u.test(request) && /(?:dependência|dependencia|requests|serviço externo|servico externo)/u.test(evidence))
    || (/(?:pelo menos uma vez|at least once)/u.test(request) && /(?:exatamente uma vez|exactly once)/u.test(evidence))
    || (/(?:retorno|retornar).*(?:string|texto)/u.test(request) && /\b(?:int|integer)\b/u.test(evidence));
}
