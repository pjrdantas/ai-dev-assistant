import test from 'node:test';
import assert from 'node:assert/strict';

import { evaluateRequirementCoverage, extractRequirements } from '../src/knowledge/requirementCoveragePoc.js';
import { requirementCorpus } from './fixtures/r8-01-requirement-corpus.js';

test('R8-01 corpus has at least 20 cross-domain offline cases', () => {
  assert.ok(requirementCorpus.length >= 20);
  assert.ok(new Set(requirementCorpus.map((item) => item.domain)).size >= 6);
  assert.ok(requirementCorpus.some((item) => /IMPORTANTE:|Ao final/u.test(item.request)));
});

test('R8-01 coverage classification matches the corpus without special-case domain rules', () => {
  const results = requirementCorpus.map((item) => ({ item, result: evaluateRequirementCoverage(item.request, item.solution) }));
  for (const { item, result } of results) {
    assert.equal(result.classification, item.expected, item.id);
    assert.ok(result.assessments.some((assessment) => assessment.status === item.expectedStatus), item.id);
  }
  assert.ok(results.some(({ result }) => result.classification === 'FULL'));
  assert.ok(results.some(({ result }) => result.classification === 'PARTIAL'));
  assert.ok(results.some(({ result }) => result.assessments.some((assessment) => assessment.status === 'UNKNOWN')));
  assert.ok(results.some(({ result }) => result.assessments.some((assessment) => assessment.status === 'CONTRADICTED')));
  assert.equal(requirementCorpus.filter((item) => item.baselineFull).length, 22);
  assert.equal(requirementCorpus.filter((item) => item.expected === 'FULL').length, 7);
  for (const classification of ['FULL', 'PARTIAL', 'NONE'] as const) {
    assert.notEqual(results.every(({ result }) => result.classification === classification), true, `trivial ${classification} classifier`);
  }
});

test('R8-01 never declares FULL when a mandatory requirement lacks evidence', () => {
  const result = evaluateRequirementCoverage('Implemente a função foo e obrigatoriamente inclua testes pytest.', 'def foo():\n    return 1');
  assert.equal(result.classification, 'PARTIAL');
  assert.equal(result.unsupportedMandatory, true);
  assert.ok(result.assessments.some((assessment) => assessment.status === 'UNKNOWN'));
});

test('R8-01 preserves explicit negative requirements', () => {
  const satisfied = evaluateRequirementCoverage('Não modifique arquivos existentes.', 'Nenhum arquivo existente foi modificado.');
  const violated = evaluateRequirementCoverage('Não modifique arquivos existentes.', 'Arquivos existentes foram modificados.');
  assert.equal(satisfied.classification, 'FULL');
  assert.equal(violated.classification, 'PARTIAL');
  assert.ok(violated.assessments.some((assessment) => assessment.status === 'CONTRADICTED'));
});

test('R8-02 detects mandatory language variants before content tokenization', () => {
  for (const request of [
    'Obrigatoriamente inclua testes.',
    'A solução deve registrar erros.',
    'É obrigatório validar a entrada.',
    'The handler must validate input.',
    'The field is required.',
  ]) {
    const [requirement] = extractRequirements(request);
    assert.equal(requirement?.mandatory, true, request);
    assert.equal(requirement?.polarity, 'MUST', request);
  }
});

test('R8-02 keeps partial endpoint evidence separate from conditional requirements', () => {
  const result = evaluateRequirementCoverage(
    'Crie endpoint POST /users que valide email e retorne 400 para entrada inválida.',
    'POST /users cria usuário e retorna 201.',
  );
  assert.equal(result.classification, 'PARTIAL');
  assert.ok(result.assessments.some((assessment) => assessment.status === 'UNKNOWN'));
  assert.ok(result.assessments.some((assessment) => assessment.conditionalContext !== undefined));
  assert.ok(!result.assessments.some((assessment) => assessment.status === 'CONTRADICTED'));
});

test('R8-01 distinguishes absent evidence from an explicitly indeterminate answer', () => {
  const missing = evaluateRequirementCoverage('A implementação deve incluir cache local.', 'A função retorna o valor recebido e registra a chamada.');
  const unknown = evaluateRequirementCoverage('A implementação deve ser compatível com Python 3.11.', 'A versão não foi indicada.');
  assert.ok(missing.assessments.some((assessment) => assessment.status === 'MISSING'));
  const unknownAssessment = unknown.assessments.find((assessment) => assessment.status === 'UNKNOWN');
  assert.ok(unknownAssessment);
  assert.deepEqual(unknownAssessment.evidence, ['A versão não foi indicada.']);
  assert.equal(unknown.classification, 'NONE');
});
