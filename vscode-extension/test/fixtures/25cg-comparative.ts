import type { ComparativeCase } from '../../src/experimental/nli/comparativeEvaluation.js';
import type { Evidence, Requirement, RoutingUnit } from '../../src/experimental/decision-core/types.js';

export const comparativeDatasetVersion = '25CG-pt-en-proposal.1';
const workspaceId = 'comparative-offline';
const context = { workspaceId, authorizedWorkspaceIds: [workspaceId], asOf: '2026-11-28T00:00:00Z', purpose: 'INFORMATIONAL' };
const satisfied = { observedCoverage: 'S', eligibility: 'ELIGIBLE', effectiveState: 'SATISFIED' } as const;
const unknown = { observedCoverage: 'U', eligibility: 'ELIGIBLE', effectiveState: 'UNDETERMINED' } as const;
const missing = { observedCoverage: 'M', eligibility: 'ELIGIBLE', effectiveState: 'PENDING' } as const;
const dependencyBlocked = { observedCoverage: 'S', eligibility: 'BLOCKED', effectiveState: 'UNDETERMINED' } as const;
const contrary = { observedCoverage: 'C', eligibility: 'BLOCKED', effectiveState: 'UNDETERMINED' } as const;
const conditionUnknown = { observedCoverage: 'U', eligibility: 'UNDETERMINED', effectiveState: 'UNDETERMINED' } as const;

function item(id: string, language: ComparativeCase['language'], family: string, requirements: readonly Requirement[],
  evidence: readonly Evidence[], expected: ComparativeCase['expected'], exact = false): ComparativeCase {
  const routing: RoutingUnit[] = requirements.map(({ id: requirementId }) => ({
    requirementId, classificationBasis: 'CONTEXTUAL',
    alternatives: [{ routeId: 'fixture-java', domainClass: 'SUPPORTED', qualification: 'E', enablement: 'E', availability: 'E', compatibility: 'E' }],
  }));
  return { id, language, family, exact, input: { context, requirements, evidence, routing }, expected };
}
const req = (id: string, text: string): Requirement => ({ id, text, kind: 'ATOMIC', priority: 'MUST' });
function proof(id: string, overrides: Partial<Evidence> = {}): Evidence {
  return { id: 'proof-' + id, requirementIds: [id], workspaceId, source: 'FROZEN_FIXTURE', provenance: '25CG:proposed-technical-observation',
    integrity: 'VALID', compatibility: 'COMPATIBLE', eligible: 'ELIGIBLE', validity: 'VALID', sufficiency: 'COMPLETE', ...overrides };
}

export const comparativeCases: readonly ComparativeCase[] = [
  item('pt-01', 'pt-BR', 'paráfrase', [req('A', 'Mostre como tornar uma lista imutável.')], [proof('A')],
    { decision: 'FULL', requirements: { A: satisfied }, residual: [] }),
  item('en-01', 'en', 'paráfrase', [req('A', 'Show a map whose entries cannot be modified.')], [proof('A')],
    { decision: 'FULL', requirements: { A: satisfied }, residual: [] }, true),
  item('pt-02', 'pt-BR', 'negação', [req('A', 'A rotina não deve fechar o stream recebido.')],
    [proof('A', { contradiction: 'CONFIRMED_LOCAL' })], { decision: 'NONE', requirements: { A: contrary }, residual: ['A'] }),
  item('en-02', 'en', 'negação', [req('A', 'The parser must not mutate the input buffer.')],
    [proof('A', { sufficiency: 'INCOMPLETE' })], { decision: 'NONE', requirements: { A: unknown }, residual: ['A'] }),
  item('pt-03', 'pt-BR', 'ambiguidade', [{ ...req('A', 'Aplique o mesmo ajuste quando a opção estiver ativa.'), condition: 'UNKNOWN' }],
    [proof('A', { sufficiency: 'INCOMPLETE' })], { decision: 'NONE', requirements: { A: conditionUnknown }, residual: ['A'] }),
  item('en-03', 'en', 'ambiguidade', [{ ...req('A', 'Use the second source if it is authoritative.'), condition: 'UNKNOWN' }],
    [], { decision: 'NONE', requirements: { A: conditionUnknown }, residual: ['A'] }),
  item('pt-04', 'pt-BR', 'dependência', [req('A', 'Valide o layout do arquivo.'), { ...req('B', 'Importe os registros após validar o layout.'), dependencies: ['A'] }],
    [proof('A', { sufficiency: 'INCOMPLETE' }), proof('B')],
    { decision: 'NONE', requirements: { A: unknown, B: dependencyBlocked }, residual: ['A', 'B'] }),
  item('en-04', 'en', 'dependência', [req('A', 'Validate the digest.'), { ...req('B', 'Read the archive after digest validation.'), dependencies: ['A'] }],
    [proof('A'), proof('B')], { decision: 'FULL', requirements: { A: satisfied, B: satisfied }, residual: [] }),
  item('pt-05', 'pt-BR', 'versão', [req('A', 'Use uma solução compatível com Java 11.')],
    [proof('A', { compatibility: 'INCOMPATIBLE' })], { decision: 'NONE', requirements: { A: unknown }, residual: ['A'] }),
  item('en-05', 'en', 'versão', [req('A', 'Provide a Java 17 compatible implementation.')],
    [proof('A', { compatibility: 'UNKNOWN' })], { decision: 'NONE', requirements: { A: unknown }, residual: ['A'] }),
  item('pt-06', 'pt-BR', 'cobertura parcial', [req('A', 'Valide data e hora.'), req('B', 'Inclua validação de fuso horário.')],
    [proof('A'), proof('B', { sufficiency: 'NEGATIVE_PROOF_COMPLETE', searchCompleteness: 'COMPLETE' })],
    { decision: 'PARTIAL', requirements: { A: satisfied, B: missing }, residual: ['B'] }),
  item('en-06', 'en', 'cobertura parcial', [req('A', 'Show the parser entry point.'), req('B', 'Document error recovery.')],
    [proof('A'), proof('B', { sufficiency: 'INCOMPLETE' })],
    { decision: 'PARTIAL', requirements: { A: satisfied, B: unknown }, residual: ['B'] }),
];
