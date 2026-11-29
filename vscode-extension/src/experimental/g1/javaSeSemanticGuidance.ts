import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { Requirement } from '../decision-core/types.js';
import type { MemorySearchResult } from '../../knowledge/memoryResolver.js';
import { containsSensitiveContent } from '../../security/sensitiveContent.js';
import { boundedInfer, sameTransportProvenance, type RealNliInferencePort } from '../nli/realNliBridge.js';
import type { EvidenceProvenance } from '../nli/contracts.js';
import { evaluateG1Decision } from './integration.js';
import { evaluateJavaSePilot, type JavaCompilerEvidence } from './javaSePilot.js';

type PilotInput = Parameters<typeof evaluateJavaSePilot>[0];
type PilotRegistry = Parameters<typeof evaluateJavaSePilot>[3];

export interface JavaGuidanceCandidate {
  readonly workspaceId: string;
  readonly memory: MemorySearchResult;
  readonly compiler?: JavaCompilerEvidence;
}

export interface JavaGuidanceOptions {
  readonly exact: boolean;
  readonly language: 'pt-BR' | 'en';
  readonly adapter?: RealNliInferencePort;
  readonly signal?: AbortSignal;
}

const maxCandidates = 8;
const maxPairs = 8;
const totalBudgetMs = 1000;
const maxPairBytes = 368;

function candidateId(candidate: JavaGuidanceCandidate) {
  const { memory } = candidate;
  if (!memory.origin || !memory.memoryId) return undefined;
  return JSON.stringify([memory.origin, memory.memoryId]);
}

function validCandidate(candidate: JavaGuidanceCandidate, workspaceId: string) {
  return candidate.workspaceId === workspaceId && candidate.memory.contextCompatible
    && !candidate.memory.memoryUnavailable && candidate.memory.matchType !== 'NONE'
    && candidateId(candidate) !== undefined && !!candidate.memory.reusableSolution;
}

function mayGuide(requirement: Requirement) {
  return !!requirement.text && requirement.condition !== 'UNKNOWN' && requirement.polarity !== 'RESTRICTED'
    && requirement.reuseAllowed !== false && !containsSensitiveContent(requirement.text);
}

/** Experimental selection over a single retrieval snapshot. All proof comes from the Java specialist. */
export async function evaluateJavaSeWithGuidance(input: PilotInput, candidates: readonly JavaGuidanceCandidate[],
  workspaceJavaVersion: number | undefined, registry: PilotRegistry, options: JavaGuidanceOptions) {
  const primary = candidates[0];
  const workspaceId = input.context.workspaceId;
  const hasPrimary = primary !== undefined && validCandidate(primary, workspaceId);
  const baseline = evaluateJavaSePilot(input, hasPrimary ? primary.memory : { matchType: 'NONE', contextCompatible: false },
    workspaceJavaVersion, registry, hasPrimary ? primary.compiler : undefined);
  const trace: { requirementId: string; candidateId: string; label: string; verified: boolean }[] = [];
  const adapter = options.adapter;
  if (options.exact || !adapter || options.signal?.aborted || input.context.purpose !== 'INFORMATIONAL') {
    return { baseline: baseline.decision, decision: baseline.decision, trace };
  }

  const pending = new Set(baseline.decision.requirementAssessments.filter(item => item.observedCoverage === 'U')
    .map(item => item.requirementId));
  const eligible = new Set(baseline.decision.routing.filter(route => route.selectionEligible).map(route => route.requirementId));
  const deadline = performance.now() + totalBudgetMs;
  const baselinePositive = baseline.evidence.filter(proof => proof.sufficiency === 'COMPLETE');
  const seenPrimary = hasPrimary ? candidateId(primary) : undefined;

  for (const requirement of input.requirements) {
    if (!pending.has(requirement.id) || !eligible.has(requirement.id) || !mayGuide(requirement)) continue;
    const seen = new Set(seenPrimary === undefined ? [] : [seenPrimary]);
    for (const candidate of candidates.slice(0, maxCandidates)) {
      if (!validCandidate(candidate, workspaceId)) continue;
      const id = candidateId(candidate)!;
      const text = candidate.memory.reusableSolution!;
      if (seen.has(id) || Buffer.byteLength(text) + Buffer.byteLength(requirement.text!) > maxPairBytes
        || containsSensitiveContent(text)) continue;
      seen.add(id);
      if (trace.length >= maxPairs) break;
      const remaining = Math.floor(deadline - performance.now());
      if (remaining < 1 || options.signal?.aborted) return { baseline: baseline.decision, decision: baseline.decision, trace };
      const label = await semanticLabel(adapter, requirement, candidate, options.language, remaining, options.signal);
      const attempt = { requirementId: requirement.id, candidateId: id, label, verified: false };
      trace.push(attempt);
      if (label === 'UNAVAILABLE' || options.signal?.aborted) return { baseline: baseline.decision, decision: baseline.decision, trace };
      if (label !== 'ENTAILMENT') continue;

      const checked = evaluateJavaSePilot(input, candidate.memory, workspaceJavaVersion, registry, candidate.compiler);
      const positives = checked.evidence.filter(proof => proof.sufficiency === 'COMPLETE');
      if (!positives.some(proof => proof.requirementIds.includes(requirement.id))) continue;
      // A single candidate must substantiate the positive coverage already established.
      if (!baselinePositive.every(previous => previous.requirementIds.every(previousId =>
        positives.some(proof => proof.requirementIds.includes(previousId))))) continue;
      const additions = positives.filter(proof => proof.requirementIds.every(id => pending.has(id)));
      const decision = evaluateG1Decision({ ...input, evidence: [...baseline.evidence, ...additions] }, baseline.intake, registry);
      if (!baseline.decision.reusedRequirementIds.every(reused => decision.reusedRequirementIds.includes(reused))) continue;
      attempt.verified = true;
      return { baseline: baseline.decision, decision, trace };
    }
  }
  return { baseline: baseline.decision, decision: baseline.decision, trace };
}

async function semanticLabel(adapter: RealNliInferencePort, requirement: Requirement, candidate: JavaGuidanceCandidate,
  language: JavaGuidanceOptions['language'], remaining: number, signal?: AbortSignal) {
  const evidence = candidate.memory.reusableSolution!;
  const text = requirement.text!;
  const caseId = createHash('sha256').update(JSON.stringify([candidate.workspaceId, requirement.id, text, candidateId(candidate), evidence])).digest('hex');
  const provenance: EvidenceProvenance = { caseId, language, dataset: 'calibration',
    domain: 'software-engineering', evidenceSource: 'workspace-observation' };
  try {
    const result = await boundedInfer(adapter, { requirementId: requirement.id, requirement: text, evidence, provenance }, remaining, signal);
    return sameTransportProvenance(result.provenance, provenance)
      && result.adapter?.name === adapter.name && result.adapter?.version === adapter.version ? result.label : 'UNAVAILABLE';
  } catch { return 'UNAVAILABLE'; }
}

/** Equal-budget experiment. Each arm can submit at most one artifact to the same Java verifier. */
export async function compareJavaSeCandidateSelection(input: PilotInput, candidates: readonly JavaGuidanceCandidate[],
  workspaceJavaVersion: number | undefined, registry: PilotRegistry, options: JavaGuidanceOptions) {
  const shared = structuredClone(input);
  const snapshot = structuredClone(candidates).slice(0, maxCandidates);
  const noMemory: MemorySearchResult = { matchType: 'NONE', contextCompatible: false };
  const seen = new Set<string>();
  const pool = snapshot.filter(candidate => {
    if (!validCandidate(candidate, shared.context.workspaceId) || containsSensitiveContent(candidate.memory.reusableSolution!)) return false;
    const id = candidateId(candidate)!;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  // Exact selection never substitutes a later retrieval candidate for the exact hit.
  const first = snapshot[0];
  const primary = options.exact ? (first && pool.includes(first) ? first : undefined) : pool[0];
  const inspect = (candidate?: JavaGuidanceCandidate) => {
    const started = performance.now();
    const cpu = process.cpuUsage();
    const rssBefore = process.memoryUsage.rss();
    const outcome = evaluateJavaSePilot(shared, candidate?.memory ?? noMemory, workspaceJavaVersion, registry, candidate?.compiler);
    return { ...outcome, selected: candidate?.memory.memoryId, technicalChecks: candidate ? 1 : 0,
      metrics: { wallMs: performance.now() - started, cpu: process.cpuUsage(cpu), rssBefore, rssAfter: process.memoryUsage.rss() } };
  };
  const deterministic = inspect(primary);
  const started = performance.now();
  const cpu = process.cpuUsage();
  const rssBefore = process.memoryUsage.rss();
  const signals: { requirementId: string; candidateId: string; label: string }[] = [];
  let assisted = primary;
  const adapter = options.adapter;
  if (!options.exact && pool.length > 1 && adapter && shared.context.purpose === 'INFORMATIONAL' && !options.signal?.aborted) {
    const routeOnly = evaluateJavaSePilot(shared, noMemory, workspaceJavaVersion, registry).decision;
    const eligible = new Set(routeOnly.routing.filter(route => route.selectionEligible).map(route => route.requirementId));
    const deadline = started + totalBudgetMs;
    let unavailable = false;
    for (const candidate of pool) {
      let support = 0;
      let contradiction = false;
      for (const requirement of shared.requirements) {
        if (!eligible.has(requirement.id) || !mayGuide(requirement)
          || Buffer.byteLength(candidate.memory.reusableSolution!) + Buffer.byteLength(requirement.text!) > maxPairBytes) continue;
        if (signals.length >= maxPairs) break;
        const remaining = Math.floor(deadline - performance.now());
        if (remaining < 1 || options.signal?.aborted) { unavailable = true; break; }
        const label = await semanticLabel(adapter, requirement, candidate, options.language, remaining, options.signal);
        signals.push({ requirementId: requirement.id, candidateId: candidate.memory.memoryId!, label });
        if (label === 'UNAVAILABLE' || options.signal?.aborted) { unavailable = true; break; }
        if (label === 'ENTAILMENT') support++;
        if (label === 'CONTRADICTION') contradiction = true;
      }
      if (unavailable) break;
      if (support > 0 && !contradiction) { assisted = candidate; break; }
    }
  }
  const hybrid = inspect(assisted);
  return { deterministic, hybrid, signals,
    hybridTotal: { wallMs: performance.now() - started, cpu: process.cpuUsage(cpu), rssBefore, rssAfter: process.memoryUsage.rss() } };
}
