import { createHash } from 'node:crypto';

import { MatchType } from './memoryMatch.js';
import type { ProjectContext, ProjectContextProvider } from '../context/projectContextContracts.js';
import type { LocalEmbeddingProvider } from '../infrastructure/onnx/localEmbeddingProvider.js';
import { memoryScope, normalizePrompt, projectContextKey } from '../infrastructure/file/localMemoryStore.js';
import type { LocalKnowledge, LocalMemoryMatch, MemoryRepository } from './memoryRepository.js';
import { MongoMemoryUnavailableError } from '../infrastructure/mongo/mongoConnectionManager.js';
import { sanitizePrompt } from '../security/promptSanitization.js';
import { containsSensitiveContent } from '../security/sensitiveContent.js';
import { isReusableCapturedInteraction } from '../infrastructure/mongo/mongoInteractionStore.js';
import type { InteractionSemanticMatch, MongoInteractionStore } from '../infrastructure/mongo/mongoInteractionStore.js';
import { confirmsTechnicalEquivalence, requiresTechnicalEvidence } from './technicalEquivalence.js';
import { classifyRequestIntent, confirmsParaphraseScope } from './semanticScopeEquivalence.js';

const MAX_PROMPT_CHARACTERS = 20_000;
const PARTIAL_SIMILARITY_THRESHOLD = 0.70;
const MAX_DIAGNOSTIC_CANDIDATES = 32;
const MAX_INTERACTIONS_TO_INDEX = 3;

export interface MemorySearchResult {
  readonly matchType: MatchType;
  readonly origin?: 'MEMORY' | 'INTERACTION';
  readonly similarity?: number;
  readonly contextCompatible: boolean;
  readonly contextMismatchReason?: 'PROJECT_CONTEXT_MISMATCH';
  readonly memoryId?: string;
  readonly reusableSolution?: string;
  readonly memoryUnavailable?: boolean;
}

export interface MemorySearchDiagnostic {
  readonly buildVersion: string;
  readonly promptFingerprint: string;
  readonly promptLength: number;
  readonly queryKind: 'ORIGINAL' | 'SEMANTIC';
  readonly candidates: readonly MemorySearchDiagnosticCandidate[];
  readonly matchType: MatchType;
  readonly reason: 'EXACT' | 'SEMANTIC_FULL' | 'SEMANTIC_PARTIAL' | 'SEMANTIC_PARTIAL_INCOMPATIBLE_CONTEXT' | 'NO_CANDIDATE';
  readonly thresholdApplied: number;
  readonly exactOrigin?: 'MEMORY' | 'INTERACTION';
  readonly selectedMemoryId?: string;
  readonly semanticMetrics?: { readonly queryEmbeddingMs: number; readonly indexingMs: number; readonly indexEmbeddingMs: number; readonly indexEmbeddingCalls: number; readonly indexed: number; readonly indexSkipped: number; readonly durationMs: number };
  readonly selectedOrigin?: 'MEMORY' | 'INTERACTION';
}

export interface MemorySearchDiagnosticCandidate {
  readonly memoryId: string;
  readonly origin: 'MEMORY' | 'INTERACTION';
  readonly similarity: number;
  readonly contextCompatible: boolean;
  readonly technicalEquivalence: boolean;
  readonly decision: 'SELECTED' | 'REJECTED' | 'NOT_ELIGIBLE';
  readonly reason: 'SELECTED' | 'BELOW_THRESHOLD' | 'INCOMPATIBLE_CONTEXT' | 'TECHNICAL_EQUIVALENCE_FAILED' | 'SENSITIVE_CONTENT' | 'NOT_SELECTED';
}

export type MemorySearchDiagnosticSink = (diagnostic: MemorySearchDiagnostic) => void;

/** Resolves reusable knowledge without owning persistence or save decisions. */
export class MemoryResolver {
  public constructor(
    private readonly memory: MemoryRepository,
    private readonly embeddings: LocalEmbeddingProvider,
    private readonly projectContext: ProjectContextProvider,
    private readonly onSearchDiagnostic?: MemorySearchDiagnosticSink,
    private readonly interactions?: Pick<MongoInteractionStore, 'findCompletedExact'> & Partial<Pick<MongoInteractionStore, 'findCompletedSimilar' | 'findUnindexedCompleted' | 'indexCompletedInteraction' | 'recordSearchEmbedding'>>,
    private readonly buildVersion = 'unknown',
  ) {}

  public async search(request: string, queryKind: 'ORIGINAL' | 'SEMANTIC' = 'ORIGINAL'): Promise<MemorySearchResult> {
    const prompt = validateRequest(request);
    const scopeRequest = sanitizePrompt(request);
    rejectSensitiveContent(request);
    rejectSensitiveContent(prompt);
    const workspaceKey = this.currentWorkspaceKey();
    const context = await this.captureContext(workspaceKey);
    if (!this.isCurrentWorkspace(workspaceKey)) return none();
    let exact: LocalKnowledge | undefined;
    try {
      exact = await this.memory.findExact(prompt, context, { workspaceKey });
    } catch (error) {
      if (error instanceof MongoMemoryUnavailableError) return unavailable();
      throw error;
    }
    if (exact !== undefined && (!requiresTechnicalEvidence(prompt) || confirmsTechnicalEquivalence(prompt, exact.originalRequest, exact.response))) {
      if (!this.isCurrentWorkspace(workspaceKey)) return none();
      if (containsSensitiveContent(exact.originalRequest) || containsSensitiveContent(exact.response)) return none();
      const reused = await this.requireReuse(exact.id, workspaceKey, projectContextKey(context));
      if (reused === undefined) return none();
      if (!this.isCurrentWorkspace(workspaceKey)) return none();
      this.diagnoseExact(prompt, queryKind, reused.id, 'MEMORY');
      return full(reused, 1);
    }

    if (this.interactions !== undefined && workspaceKey !== undefined) {
      let interaction: Awaited<ReturnType<Pick<MongoInteractionStore, 'findCompletedExact'>['findCompletedExact']>>;
      try {
        interaction = await this.interactions.findCompletedExact(prompt, [workspaceKey]);
      } catch (error) {
        if (error instanceof MongoMemoryUnavailableError) return unavailable();
        throw error;
      }
      if (interaction !== undefined && interaction.response !== undefined && isReusableCapturedInteraction(interaction)
        && (!requiresTechnicalEvidence(prompt) || confirmsTechnicalEquivalence(prompt, interaction.originalRequest, interaction.response))) {
        if (!this.isCurrentWorkspace(workspaceKey)) return none();
        this.diagnoseExact(prompt, queryKind, interaction.interactionId, 'INTERACTION');
        return { matchType: 'FULL', origin: 'INTERACTION', similarity: 1, contextCompatible: true, memoryId: interaction.interactionId, reusableSolution: interaction.response };
      }
    }

    const semanticStarted = performance.now();
    const embedding = await this.embeddings.generate(prompt);
    const queryEmbeddingMs = performance.now() - semanticStarted;
    if (!this.isCurrentWorkspace(workspaceKey)) return none();
    if (workspaceKey !== undefined && this.interactions?.recordSearchEmbedding !== undefined) {
      try {
        await this.interactions.recordSearchEmbedding(embedding, [workspaceKey]);
      } catch (error) {
        if (error instanceof MongoMemoryUnavailableError) return unavailable();
        throw error;
      }
      if (!this.isCurrentWorkspace(workspaceKey)) return none();
    }
    const indexingStarted = performance.now();
    let indexEmbeddingMs = 0;
    let indexEmbeddingCalls = 0;
    let indexed = 0;
    let indexSkipped = 0;
    if (workspaceKey !== undefined && this.interactions?.findUnindexedCompleted && this.interactions.indexCompletedInteraction) {
      try {
        const missing = await this.interactions.findUnindexedCompleted(workspaceKey, MAX_INTERACTIONS_TO_INDEX);
        for (const record of missing.slice(0, MAX_INTERACTIONS_TO_INDEX)) {
          if (!this.isCurrentWorkspace(workspaceKey)) return none();
          const original = normalizePrompt(sanitizePrompt(record.originalRequest));
          if (original === '' || original.length > MAX_PROMPT_CHARACTERS) { indexSkipped++; continue; }
          const started = performance.now();
          indexEmbeddingCalls++;
          const vector = await this.embeddings.generate(original);
          indexEmbeddingMs += performance.now() - started;
          if (!this.isCurrentWorkspace(workspaceKey)) return none();
          if (vector.length === embedding.length && await this.interactions.indexCompletedInteraction(record, workspaceKey, vector)) indexed++;
          else indexSkipped++;
        }
      } catch (error) {
        if (error instanceof MongoMemoryUnavailableError) return unavailable();
        throw error;
      }
    }
    const indexingMs = performance.now() - indexingStarted;
    const metrics = () => ({ queryEmbeddingMs, indexingMs, indexEmbeddingMs, indexEmbeddingCalls, indexed, indexSkipped, durationMs: performance.now() - semanticStarted });
    let candidates: readonly LocalMemoryMatch[];
    try {
      candidates = await this.memory.findSimilar(embedding, context, { workspaceKey });
    } catch (error) {
      if (error instanceof MongoMemoryUnavailableError) return unavailable();
      throw error;
    }
    if (!this.isCurrentWorkspace(workspaceKey)) return none();
    let interactionCandidates: readonly InteractionSemanticMatch[] = [];
    if (this.interactions?.findCompletedSimilar !== undefined && workspaceKey !== undefined) {
      try {
        interactionCandidates = await this.interactions.findCompletedSimilar(embedding, [workspaceKey]);
      } catch (error) {
        if (error instanceof MongoMemoryUnavailableError) return unavailable();
        throw error;
      }
    }
    const safeCandidates = candidates.filter((candidate) => candidate.knowledge.response.trim() !== '' && !containsSensitiveContent(candidate.knowledge.originalRequest) && !containsSensitiveContent(candidate.knowledge.response));
    const reconciled = await this.reconcileExactLegacyCandidate(prompt, context, workspaceKey, safeCandidates);
    if (reconciled !== undefined && (!requiresTechnicalEvidence(prompt) || confirmsTechnicalEquivalence(prompt, reconciled.originalRequest, reconciled.response))) {
      const reused = await this.requireReuse(reconciled.id, workspaceKey, projectContextKey(context));
      if (reused === undefined) return none();
      if (!this.isCurrentWorkspace(workspaceKey)) return none();
      this.diagnose(scopeRequest, queryKind, candidates, 'FULL', 'SEMANTIC_FULL', reused.id, interactionCandidates, 'MEMORY', metrics());
      return full(reused, 1);
    }
    const safeInteractions = interactionCandidates.filter(({ interaction }) =>
      interaction.workspaceKey === workspaceKey && interaction.response?.trim()
      && !containsSensitiveContent(interaction.originalRequest) && !containsSensitiveContent(interaction.response));
    const compatible = safeCandidates.find((candidate) => candidate.contextCompatible
      && candidate.similarity >= PARTIAL_SIMILARITY_THRESHOLD
      && confirmsSemanticFull(scopeRequest, candidate.knowledge.originalRequest, candidate.knowledge.response));
    const compatibleInteraction = safeInteractions.find((candidate) => candidate.similarity >= PARTIAL_SIMILARITY_THRESHOLD
      && confirmsSemanticFull(scopeRequest, candidate.interaction.originalRequest, candidate.interaction.response!));
    const bestFull = compatible === undefined || (compatibleInteraction !== undefined && compatibleInteraction.similarity > compatible.similarity) ? compatibleInteraction : compatible;
    if (bestFull !== undefined) {
      if (!this.isCurrentWorkspace(workspaceKey)) return none();
      if ('interaction' in bestFull) {
        this.diagnose(scopeRequest, queryKind, candidates, 'FULL', 'SEMANTIC_FULL', bestFull.interaction.interactionId, interactionCandidates, 'INTERACTION', metrics());
        return { matchType: 'FULL', origin: 'INTERACTION', similarity: bestFull.similarity, contextCompatible: true, memoryId: bestFull.interaction.interactionId, reusableSolution: bestFull.interaction.response };
      }
      const reused = await this.requireReuse(bestFull.knowledge.id, workspaceKey, projectContextKey(context));
      if (reused === undefined) return none();
      if (!this.isCurrentWorkspace(workspaceKey)) return none();
      this.diagnose(scopeRequest, queryKind, candidates, 'FULL', 'SEMANTIC_FULL', reused.id, interactionCandidates, 'MEMORY', metrics());
      return full(reused, bestFull.similarity);
    }
    const partial = safeCandidates.find((candidate) => candidate.contextCompatible && candidate.similarity >= PARTIAL_SIMILARITY_THRESHOLD);
    const partialInteraction = safeInteractions.find((candidate) => candidate.similarity >= PARTIAL_SIMILARITY_THRESHOLD);
    const bestPartial = partial === undefined || (partialInteraction !== undefined && partialInteraction.similarity > partial.similarity) ? partialInteraction : partial;
    if (bestPartial === undefined) {
      this.diagnose(scopeRequest, queryKind, candidates, 'NONE', 'NO_CANDIDATE', undefined, interactionCandidates, undefined, metrics());
      return none();
    }
    if (!this.isCurrentWorkspace(workspaceKey)) return none();
    if ('interaction' in bestPartial) {
      this.diagnose(scopeRequest, queryKind, candidates, 'PARTIAL', 'SEMANTIC_PARTIAL', bestPartial.interaction.interactionId, interactionCandidates, 'INTERACTION', metrics());
      return { matchType: 'PARTIAL', origin: 'INTERACTION', similarity: bestPartial.similarity, contextCompatible: true, memoryId: bestPartial.interaction.interactionId, reusableSolution: bestPartial.interaction.response };
    }
    const reused = await this.requireReuse(bestPartial.knowledge.id, workspaceKey, projectContextKey(context));
    if (reused === undefined || !this.isCurrentWorkspace(workspaceKey)) return none();
    this.diagnose(scopeRequest, queryKind, safeCandidates, 'PARTIAL', 'SEMANTIC_PARTIAL', reused.id, interactionCandidates, 'MEMORY', metrics());
    return partialResult({ ...bestPartial, knowledge: reused });
  }

  private diagnose(scopeRequest: string, queryKind: 'ORIGINAL' | 'SEMANTIC', candidates: readonly LocalMemoryMatch[], matchType: MatchType, reason: MemorySearchDiagnostic['reason'], selectedMemoryId?: string, interactionCandidates: readonly InteractionSemanticMatch[] = [], selectedOrigin?: 'MEMORY' | 'INTERACTION', semanticMetrics?: MemorySearchDiagnostic['semanticMetrics']): void {
    this.onSearchDiagnostic?.({
      buildVersion: this.buildVersion,
      promptFingerprint: createHash('sha256').update(normalizePrompt(scopeRequest), 'utf8').digest('hex').slice(0, 16), promptLength: normalizePrompt(scopeRequest).length, queryKind,
      candidates: [...candidates.map((candidate) => diagnosticCandidate(candidate.knowledge.id, 'MEMORY', candidate.similarity, candidate.contextCompatible, scopeRequest, candidate.knowledge.originalRequest, candidate.knowledge.response, selectedMemoryId, selectedOrigin)),
        ...interactionCandidates.map((candidate) => diagnosticCandidate(candidate.interaction.interactionId, 'INTERACTION', candidate.similarity, true, scopeRequest, candidate.interaction.originalRequest, candidate.interaction.response ?? '', selectedMemoryId, selectedOrigin))].slice(0, MAX_DIAGNOSTIC_CANDIDATES),
      matchType, reason, thresholdApplied: PARTIAL_SIMILARITY_THRESHOLD, selectedMemoryId, selectedOrigin, semanticMetrics,
    });
  }

  private diagnoseExact(normalizedPrompt: string, queryKind: 'ORIGINAL' | 'SEMANTIC', selectedMemoryId: string, selectedOrigin: 'MEMORY' | 'INTERACTION'): void {
    this.onSearchDiagnostic?.({
      buildVersion: this.buildVersion,
      promptFingerprint: createHash('sha256').update(normalizedPrompt, 'utf8').digest('hex').slice(0, 16),
      promptLength: normalizedPrompt.length,
      queryKind,
      candidates: [{ memoryId: selectedMemoryId, origin: selectedOrigin, similarity: 1, contextCompatible: true, technicalEquivalence: true, decision: 'SELECTED', reason: 'SELECTED' }],
      matchType: 'FULL',
      reason: 'EXACT',
      thresholdApplied: PARTIAL_SIMILARITY_THRESHOLD,
      exactOrigin: selectedOrigin,
      selectedMemoryId,
      selectedOrigin,
    });
  }

  private async captureContext(workspaceKey?: string): Promise<ProjectContext | undefined> { return this.projectContext.capture(workspaceKey); }

  private currentWorkspaceKey(): string | undefined {
    const provider = this.projectContext as ProjectContextProvider & { currentWorkspaceKeys?: () => readonly string[] };
    const active = (provider as ProjectContextProvider & { currentSearchWorkspaceKey?: () => string | undefined }).currentSearchWorkspaceKey?.();
    if (active !== undefined) return active;
    const keys = provider.currentWorkspaceKeys?.() ?? [];
    return keys.length === 1 ? keys[0] : undefined;
  }

  private isCurrentWorkspace(expectedWorkspaceKey: string | undefined): boolean {
    if (expectedWorkspaceKey === undefined) return this.currentWorkspaceKey() === undefined;
    const provider = this.projectContext as ProjectContextProvider & { currentWorkspaceKeys?: () => readonly string[] };
    const active = (provider as ProjectContextProvider & { currentSearchWorkspaceKey?: () => string | undefined }).currentSearchWorkspaceKey?.();
    if (active !== undefined) return active === expectedWorkspaceKey;
    return provider.currentWorkspaceKeys?.().includes(expectedWorkspaceKey) ?? false;
  }

  private async requireReuse(id: string, workspaceKey: string | undefined, expectedContextKey: string): Promise<LocalKnowledge | undefined> {
    const reused = await this.memory.registerReuse(id);
    if (reused === undefined || reused.id !== id || reused.response.trim() === ''
      || containsSensitiveContent(reused.originalRequest) || containsSensitiveContent(reused.response)
      || reused.contextKey !== expectedContextKey
      || (memoryScope(reused) === 'WORKSPACE' && reused.workspaceKey !== workspaceKey)) return undefined;
    return reused;
  }

  private async reconcileExactLegacyCandidate(prompt: string, context: ProjectContext | undefined, workspaceKey: string | undefined, candidates: readonly LocalMemoryMatch[]): Promise<LocalKnowledge | undefined> {
    if (workspaceKey === undefined || context === undefined || this.memory.reconcileContext === undefined) return undefined;
    const candidate = candidates.find((entry) => !entry.contextCompatible && entry.similarity >= 1 - Number.EPSILON && entry.knowledge.normalizedPrompt === prompt
      && (entry.knowledge.originWorkspaceKey === workspaceKey || (memoryScope(entry.knowledge) === 'WORKSPACE' && entry.knowledge.workspaceKey === workspaceKey)));
    if (candidate === undefined) return undefined;
    return this.memory.reconcileContext(candidate.knowledge.id, context, workspaceKey);
  }
}

export function validateRequest(value: string): string {
  const prompt = normalizePrompt(sanitizePrompt(value));
  if (prompt === '' || prompt.length > MAX_PROMPT_CHARACTERS) throw new Error('A solicitação deve ter entre 1 e 20.000 caracteres.');
  return prompt;
}

export function rejectSensitiveContent(value: string): void {
  if (containsSensitiveContent(value)) throw new Error('Conteúdo potencialmente sensível não pode ser usado na memória local.');
}

function full(knowledge: LocalKnowledge, similarity: number): MemorySearchResult {
  return { matchType: 'FULL', origin: 'MEMORY', similarity, contextCompatible: true, memoryId: knowledge.id, reusableSolution: knowledge.response };
}

function partialResult(candidate: LocalMemoryMatch): MemorySearchResult {
  return { matchType: 'PARTIAL', origin: 'MEMORY', similarity: candidate.similarity, contextCompatible: candidate.contextCompatible,
    ...(candidate.contextCompatible ? {} : { contextMismatchReason: 'PROJECT_CONTEXT_MISMATCH' as const }), memoryId: candidate.knowledge.id, reusableSolution: candidate.knowledge.response };
}

function none(): MemorySearchResult { return { matchType: 'NONE', contextCompatible: false }; }
function unavailable(): MemorySearchResult { return { matchType: 'NONE', contextCompatible: false, memoryUnavailable: true }; }

// The technical verifier covers a limited set of contracts, so it cannot attest changes to free-form scope.
function confirmsSemanticFull(prompt: string, originalRequest: string, response: string): boolean {
  const historical = sanitizePrompt(originalRequest);
  if (confirmsParaphraseScope(prompt, historical, response)) return true;
  const intent = classifyRequestIntent(prompt);
  if (intent === 'CONCEPTUAL') {
    return requiresTechnicalEvidence(prompt)
      ? confirmsTechnicalEquivalence(prompt, historical, response)
      : normalizePrompt(historical) === normalizePrompt(prompt);
  }
  if (intent === 'AMBIGUOUS') return false;
  return (normalizePrompt(historical) === normalizePrompt(prompt) || confirmsParaphraseScope(prompt, historical, response))
    && confirmsTechnicalEquivalence(prompt, historical, response);
}
function diagnosticCandidate(
  memoryId: string,
  origin: 'MEMORY' | 'INTERACTION',
  similarity: number,
  contextCompatible: boolean,
  prompt: string,
  originalRequest: string,
  response: string,
  selectedMemoryId: string | undefined,
  selectedOrigin: 'MEMORY' | 'INTERACTION' | undefined,
): MemorySearchDiagnosticCandidate {
  const sensitive = containsSensitiveContent(originalRequest) || containsSensitiveContent(response);
  const technicalEquivalence = !sensitive && confirmsSemanticFull(prompt, originalRequest, response);
  const selected = selectedMemoryId === memoryId && selectedOrigin === origin;
  const reason = selected
    ? 'SELECTED'
    : sensitive
      ? 'SENSITIVE_CONTENT'
      : similarity < PARTIAL_SIMILARITY_THRESHOLD
        ? 'BELOW_THRESHOLD'
        : !contextCompatible
          ? 'INCOMPATIBLE_CONTEXT'
          : !technicalEquivalence
            ? 'TECHNICAL_EQUIVALENCE_FAILED'
            : 'NOT_SELECTED';
  return {
    memoryId, origin, similarity, contextCompatible, technicalEquivalence,
    decision: selected ? 'SELECTED' : reason === 'BELOW_THRESHOLD' || reason === 'INCOMPATIBLE_CONTEXT' || reason === 'TECHNICAL_EQUIVALENCE_FAILED' || reason === 'SENSITIVE_CONTENT' ? 'REJECTED' : 'NOT_ELIGIBLE',
    reason,
  };
}
