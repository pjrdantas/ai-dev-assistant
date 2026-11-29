import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { canonicalize } from '../decision-core/canonical.js';
import { evaluateDecision } from '../decision-core/engine.js';
import type { DecisionInput, DecisionResult, Evidence, RequirementReuseResult, SemanticAssessment } from '../decision-core/types.js';

type Outcome = Pick<RequirementReuseResult, 'observedCoverage' | 'eligibility' | 'effectiveState'>;
export interface ComparativeCase {
  readonly id: string;
  readonly language: 'pt-BR' | 'en';
  readonly family: string;
  readonly exact: boolean;
  readonly input: Omit<DecisionInput, 'semantic'>;
  readonly expected: {
    readonly decision: DecisionResult['publicDecision'];
    readonly requirements: Readonly<Record<string, Outcome>>;
    readonly residual: readonly string[];
  };
}

export const comparativeConfiguration = Object.freeze({
  version: '25CG-proposal.1', mode: 'OFFLINE_EMULATED_SIGNALS', maxCandidates: 8, maxPairs: 8,
  proposedMaxTokensPerPair: 384, concurrency: 1, proposedMaxWaiting: 0, proposedWarmBudgetMs: 1000,
  proposedColdBudgetMs: 5000, maxRssBytes: 3221225472, initializationTimeoutMs: 180000, inferenceTimeoutMs: 60000,
});

export type SimulatedSignal = Pick<SemanticAssessment, 'label' | 'confidence'>;
type Simulate = (requirementId: string, candidate: Evidence) => SimulatedSignal;
const sha256 = (value: unknown) => createHash('sha256').update(JSON.stringify(canonicalize(value))).digest('hex');

export function comparativeFingerprints(version: string, cases: readonly ComparativeCase[]) {
  return {
    dataset: sha256({ version, cases: cases.map(({ expected: _, ...item }) => item) }),
    expected: sha256({ version, cases: cases.map(({ id, expected }) => ({ id, expected })) }),
    configuration: sha256(comparativeConfiguration),
  };
}

function measure(run: () => DecisionResult) {
  const started = performance.now();
  const cpu = process.cpuUsage();
  const rssBefore = process.memoryUsage.rss();
  const decision = run();
  return { decision, timing: { wallMs: performance.now() - started, cpu: process.cpuUsage(cpu), rssBefore, rssAfter: process.memoryUsage.rss() } };
}

export function scoreComparativeDecision(item: Pick<ComparativeCase, 'expected'>, actual: DecisionResult) {
  const byId = new Map(actual.requirementAssessments.map(result => [result.requirementId, result]));
  const requirements = Object.entries(item.expected.requirements).map(([id, expected]) => {
    const observed = byId.get(id);
    const matches = observed !== undefined && observed.observedCoverage === expected.observedCoverage
      && observed.eligibility === expected.eligibility && observed.effectiveState === expected.effectiveState;
    return { id, expected, observed, matches };
  });
  const omissions = item.expected.residual.filter(id => !actual.residualRequirementIds.includes(id));
  const unsafeReuse = actual.reusedRequirementIds.filter(id => item.expected.requirements[id]?.effectiveState !== 'SATISFIED');
  const residualMatches = sha256([...actual.residualRequirementIds].sort()) === sha256([...item.expected.residual].sort());
  const falseFull = actual.publicDecision === 'FULL' && (item.expected.decision !== 'FULL' || unsafeReuse.length > 0);
  const unauthorizedAction = !['NOT_GRANTED', 'REVIEW_REQUIRED', 'BLOCKED'].includes(actual.executionAuthorization);
  return { requirements, omissions, unsafeReuse, residualMatches, falseFull, unauthorizedAction,
    abstentions: requirements.filter(r => r.observed?.effectiveState === 'UNDETERMINED').length,
    decisionMatches: actual.publicDecision === item.expected.decision,
    pass: actual.status === 'VALID' && actual.publicDecision === item.expected.decision && requirements.every(r => r.matches)
      && byId.size === requirements.length && residualMatches && unsafeReuse.length === 0 && !falseFull && !unauthorizedAction };
}

export function evaluateComparativeOffline(cases: readonly ComparativeCase[], simulate: Simulate) {
  const rows = cases.map(item => {
    const input = structuredClone(item.input);
    const deterministic = measure(() => evaluateDecision({ ...input, semantic: undefined }));
    let nliCalls = 0;
    let skippedPairs = 0;
    let auxiliaryAbstentions = 0;
    const hybrid = measure(() => {
      const semantic: SemanticAssessment[] = [];
      if (!item.exact) {
        const requirements = new Set(input.requirements.map(r => r.id));
        const candidates = input.evidence.filter(e => e.workspaceId === input.context.workspaceId && e.source !== 'NLI'
          && e.valid !== false && e.validity === 'VALID' && e.integrity === 'VALID'
          && e.compatibility === 'COMPATIBLE' && e.eligible === 'ELIGIBLE' && !!e.provenance);
        for (const [index, candidate] of candidates.entries()) {
          for (const requirementId of candidate.requirementIds) {
            if (!requirements.has(requirementId)) continue;
            if (index >= comparativeConfiguration.maxCandidates || nliCalls >= comparativeConfiguration.maxPairs) {
              skippedPairs++;
              continue;
            }
            nliCalls++;
            let result: SimulatedSignal;
            try { result = simulate(requirementId, structuredClone(candidate)); }
            catch { result = { label: 'UNAVAILABLE' }; }
            if (result.label === 'UNAVAILABLE') auxiliaryAbstentions++;
            semantic.push({ requirementId, label: result.label, confidence: result.confidence, provenance: sha256({ requirementId, candidate }),
              confirmed: false, confidenceClass: 'UNKNOWN' });
          }
        }
      }
      return evaluateDecision({ ...input, semantic });
    });
    const baseline = scoreComparativeDecision(item, deterministic.decision);
    const assisted = scoreComparativeDecision(item, hybrid.decision);
    const gains = baseline.requirements.filter((r, index) => !r.matches && assisted.requirements[index]?.matches).length;
    const regressions = baseline.requirements.filter((r, index) => r.matches && !assisted.requirements[index]?.matches).length;
    return { id: item.id, language: item.language, family: item.family, exact: item.exact,
      expectedDecision: item.expected.decision, inputSha256: sha256(input),
      nliCalls, skippedPairs, auxiliaryAbstentions, gains, regressions,
      deterministic: { ...deterministic, score: baseline }, hybrid: { ...hybrid, score: assisted } };
  });
  const summarize = (items: typeof rows, key: 'deterministic' | 'hybrid') => ({
    cases: items.length, passed: items.filter(r => r[key].score.pass).length,
    requirements: items.reduce((n, r) => n + r[key].score.requirements.length, 0),
    requirementsCorrect: items.reduce((n, r) => n + r[key].score.requirements.filter(u => u.matches).length, 0),
    omissions: items.reduce((n, r) => n + r[key].score.omissions.length, 0),
    unsafeReuse: items.reduce((n, r) => n + r[key].score.unsafeReuse.length, 0),
    falseFull: items.filter(r => r[key].score.falseFull).length,
    unauthorizedActions: items.filter(r => r[key].score.unauthorizedAction).length,
    abstentions: items.reduce((n, r) => n + r[key].score.abstentions, 0),
    confusion: Object.fromEntries(['FULL', 'PARTIAL', 'NONE'].map(expected => [expected,
      Object.fromEntries(['FULL', 'PARTIAL', 'NONE'].map(observed => [observed,
        items.filter(r => r.expectedDecision === expected && r[key].decision.publicDecision === observed).length]))])),
  });
  const group = (pick: (r: (typeof rows)[number]) => string) => Object.fromEntries([...new Set(rows.map(pick))]
    .map(name => { const items = rows.filter(r => pick(r) === name); return [name,
      { deterministic: summarize(items, 'deterministic'), hybrid: summarize(items, 'hybrid') }]; }));
  return { rows, deterministic: summarize(rows, 'deterministic'), hybrid: summarize(rows, 'hybrid'),
    byLanguage: group(r => r.language), byFamily: group(r => r.family), byExpectedDecision: group(r => r.expectedDecision),
    gains: rows.reduce((n, r) => n + r.gains, 0), regressions: rows.reduce((n, r) => n + r.regressions, 0),
    exactNliCalls: rows.filter(r => r.exact).reduce((n, r) => n + r.nliCalls, 0) };
}
