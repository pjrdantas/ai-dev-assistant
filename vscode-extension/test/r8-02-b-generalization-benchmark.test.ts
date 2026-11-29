import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

import { evaluateRequirementCoverage } from '../src/knowledge/requirementCoveragePoc.js';
import { r8_02_b_corpus, type GeneralizationCase } from './fixtures/r8-02-b-generalization-corpus.js';

type Classification = 'FULL' | 'PARTIAL' | 'NONE';
type Status = 'SATISFIED' | 'MISSING' | 'CONTRADICTED' | 'UNKNOWN';

interface RunResult {
  readonly classification: Classification;
  readonly statuses: readonly Status[];
  readonly elapsedMs: number;
}

const STOP = new Set(['a', 'as', 'ao', 'aos', 'com', 'da', 'das', 'de', 'do', 'dos', 'e', 'em', 'for', 'na', 'nas', 'no', 'nos', 'o', 'os', 'para', 'por', 'que', 'the', 'and', 'with', 'must', 'should', 'shall', 'not', 'não', 'nao', 'uma', 'um', 'is', 'are', 'to', 'of', 'in', 'on', 'only']);

function terms(value: string): Set<string> {
  return new Set((value.toLocaleLowerCase('en-US').normalize('NFD').replace(/[\u0300-\u036f]/gu, '').match(/[a-z][a-z0-9_/-]{2,}/gu) ?? []).filter((term) => !STOP.has(term)));
}

/** Deliberately simple token baseline: overlap only, with no polarity, scope or condition model. */
function lexicalBaseline(item: GeneralizationCase): RunResult {
  const solutionTerms = terms(item.solution);
  const statuses = item.requirements.map((requirement) => {
    const requiredTerms = terms(requirement.text);
    const overlap = [...requiredTerms].filter((term) => solutionTerms.has(term)).length;
    return overlap >= Math.max(1, Math.ceil(requiredTerms.size * 0.35)) ? 'SATISFIED' as const : 'MISSING' as const;
  });
  const classification = statuses.every((status) => status === 'SATISFIED')
    ? 'FULL'
    : statuses.some((status) => status === 'SATISFIED') ? 'PARTIAL' : 'NONE';
  return { classification, statuses, elapsedMs: 0 };
}

function runPoc(item: GeneralizationCase): RunResult {
  const started = performance.now();
  const result = evaluateRequirementCoverage(item.request, item.solution);
  return { classification: result.classification, statuses: result.assessments.map((assessment) => assessment.status), elapsedMs: performance.now() - started };
}

function matrix<T extends string>(expected: readonly T[], actual: readonly T[]): Record<string, Record<string, number>> {
  const output: Record<string, Record<string, number>> = {};
  for (let index = 0; index < Math.max(expected.length, actual.length); index += 1) {
    const expectedValue = expected[index] ?? 'MISSING_EXPECTATION';
    const actualValue = actual[index] ?? 'MISSING_PREDICTION';
    output[expectedValue] ??= {};
    output[expectedValue][actualValue] = (output[expectedValue][actualValue] ?? 0) + 1;
  }
  return output;
}

function binaryMetrics(expected: readonly string[], actual: readonly string[], positive: string): { precision: number; recall: number } {
  let tp = 0; let fp = 0; let fn = 0;
  for (let index = 0; index < expected.length; index += 1) {
    const e = expected[index] === positive;
    const a = actual[index] === positive;
    if (e && a) tp += 1;
    else if (!e && a) fp += 1;
    else if (e && !a) fn += 1;
  }
  return { precision: tp + fp === 0 ? 0 : tp / (tp + fp), recall: tp + fn === 0 ? 0 : tp / (tp + fn) };
}

function summarize(items: readonly GeneralizationCase[], runner: (item: GeneralizationCase) => RunResult) {
  const runs = items.map((item) => ({ item, run: runner(item) }));
  const expectedClassification = items.map((item) => item.expected);
  const actualClassification = runs.map(({ run }) => run.classification);
  const expectedStatuses = items.flatMap((item) => item.requirements.map((requirement) => requirement.expectedStatus));
  const actualStatuses = runs.flatMap(({ item, run }) => item.requirements.map((_, index) => run.statuses[index] ?? 'MISSING_PREDICTION'));
  const full = binaryMetrics(expectedClassification, actualClassification, 'FULL');
  const partial = binaryMetrics(expectedClassification, actualClassification, 'PARTIAL');
  const contradiction = binaryMetrics(expectedStatuses, actualStatuses, 'CONTRADICTED');
  const unknown = binaryMetrics(expectedStatuses, actualStatuses, 'UNKNOWN');
  const correctRequirements = expectedStatuses.filter((status, index) => status === actualStatuses[index]).length;
  const perGroup = (selector: (item: GeneralizationCase) => string) => Object.fromEntries([...new Set(items.map(selector))].map((group) => {
    const selected = runs.filter(({ item }) => selector(item) === group);
    return [group, { cases: selected.length, accuracy: selected.filter(({ item, run }) => item.expected === run.classification).length / selected.length }];
  }));
  return {
    cases: items.length,
    expectedDistribution: Object.fromEntries(['FULL', 'PARTIAL', 'NONE'].map((label) => [label, expectedClassification.filter((value) => value === label).length])),
    predictedDistribution: Object.fromEntries(['FULL', 'PARTIAL', 'NONE'].map((label) => [label, actualClassification.filter((value) => value === label).length])),
    classificationConfusion: matrix(expectedClassification, actualClassification),
    fullPrecision: full.precision,
    falseFullRate: actualClassification.filter((value, index) => value === 'FULL' && expectedClassification[index] !== 'FULL').length / Math.max(1, actualClassification.filter((value) => value === 'FULL').length),
    partialPrecision: partial.precision,
    partialRecall: partial.recall,
    requirementAccuracy: correctRequirements / expectedStatuses.length,
    contradiction: { ...contradiction, confusion: matrix(expectedStatuses, actualStatuses) },
    unknown: { ...unknown },
    byDomain: perGroup((item) => item.domain),
    byLanguage: perGroup((item) => item.language),
    latencyMs: { total: runs.reduce((sum, { run }) => sum + run.elapsedMs, 0), mean: runs.reduce((sum, { run }) => sum + run.elapsedMs, 0) / runs.length, max: Math.max(...runs.map(({ run }) => run.elapsedMs)) },
    errors: runs.filter(({ item, run }) => item.expected !== run.classification || item.requirements.some((requirement, index) => requirement.expectedStatus !== run.statuses[index])).map(({ item, run }) => ({ id: item.id, domain: item.domain, language: item.language, expected: item.expected, predicted: run.classification, expectedStatuses: item.requirements.map((requirement) => requirement.expectedStatus), predictedStatuses: run.statuses })),
  };
}

test('R8-02-B runs an independent holdout comparison without changing the evaluator', () => {
  assert.equal(r8_02_b_corpus.length, 50);
  assert.equal(new Set(r8_02_b_corpus.map((item) => item.id)).size, r8_02_b_corpus.length);
  assert.ok(r8_02_b_corpus.filter((item) => item.language === 'pt').length >= 20);
  assert.ok(r8_02_b_corpus.filter((item) => item.language === 'en').length >= 20);
  assert.ok(r8_02_b_corpus.some((item) => item.domain === 'banana-variety'));
  assert.ok(r8_02_b_corpus.some((item) => item.domain === 'long-tail'));

  const baseline = summarize(r8_02_b_corpus, lexicalBaseline);
  const poc = summarize(r8_02_b_corpus, runPoc);
  console.log(JSON.stringify({ benchmark: 'R8-02-B', corpus: { size: r8_02_b_corpus.length, domains: [...new Set(r8_02_b_corpus.map((item) => item.domain))], languages: { pt: r8_02_b_corpus.filter((item) => item.language === 'pt').length, en: r8_02_b_corpus.filter((item) => item.language === 'en').length } }, baseline, poc }, null, 2));
});
