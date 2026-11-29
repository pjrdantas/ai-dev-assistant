import type { LocalEmbeddingProvider } from '../infrastructure/onnx/localEmbeddingProvider.js';
import type { ProjectContext, ProjectContextProvider } from '../context/projectContextContracts.js';
import { memoryProvenance, memoryScope } from '../infrastructure/file/localMemoryStore.js';
import type { LocalKnowledge, LocalMemoryMatch, MemoryRepository, MemorySaveOptions } from './memoryRepository.js';
import { MongoMemoryUnavailableError } from '../infrastructure/mongo/mongoConnectionManager.js';
import { sanitizePrompt } from '../security/promptSanitization.js';
import { containsSensitiveContent } from '../security/sensitiveContent.js';
import { rejectSensitiveContent, validateRequest } from './memoryResolver.js';

// Calibrated with the bundled model: real pom.xml formulations score 0.850090208950.
// Keep deduplication stricter than PARTIAL (0.70), but do not require a FULL match.
export const SEMANTIC_DEDUPLICATION_THRESHOLD = 0.85;

export interface MemorySaveResult {
  readonly memoryId: string;
  readonly reusedExistingKnowledge: boolean;
  readonly memoryUnavailable?: boolean;
}

export class WorkspaceChangedError extends Error {
  public constructor() { super('O workspace de origem mudou durante a promoção.'); }
}

/** Owns local knowledge writes, deduplication and persistence decisions. */
export class MemoryWriter {
  public constructor(
    private readonly memory: MemoryRepository,
    private readonly embeddings: LocalEmbeddingProvider,
    private readonly projectContext: ProjectContextProvider,
  ) {}

  public async save(request: string, solution: string, expectedWorkspaceKey?: string): Promise<MemorySaveResult> {
    const sanitizedRequest = sanitizePrompt(request);
    const prompt = validateRequest(sanitizedRequest);
    const reusableSolution = validateSolution(solution);
    rejectSensitiveContent(sanitizedRequest);
    rejectSensitiveContent(prompt);
    rejectSensitiveContent(reusableSolution);
    const saveWorkspaceKey = expectedWorkspaceKey ?? this.currentWorkspaceKey();
    this.assertWorkspace(saveWorkspaceKey);
    const provenance: MemorySaveOptions = expectedWorkspaceKey === undefined
      ? { provenance: 'MANUAL', scope: 'SHARED', ...(saveWorkspaceKey === undefined ? {} : { originWorkspaceKey: saveWorkspaceKey }) }
      : { provenance: 'AUTO_PROMOTED', scope: 'WORKSPACE', workspaceKey: expectedWorkspaceKey };
    const context = await this.captureContext(saveWorkspaceKey);
    if (!this.isCurrentWorkspace(saveWorkspaceKey)) throw new WorkspaceChangedError();
    let existing: LocalKnowledge | undefined;
    try {
      existing = await this.memory.findExact(prompt, context, { workspaceKey: saveWorkspaceKey, deduplication: provenance });
    } catch (error) {
      if (error instanceof MongoMemoryUnavailableError) return { memoryId: '', reusedExistingKnowledge: false, memoryUnavailable: true };
      throw error;
    }
    if (existing !== undefined) {
      rejectSensitiveContent(existing.originalRequest);
      rejectSensitiveContent(existing.response);
      if (existing.response !== reusableSolution && this.memory.replace !== undefined) {
        this.assertWorkspace(expectedWorkspaceKey);
        let updated: LocalKnowledge | undefined;
        try {
          updated = await this.memory.replace(existing.id, reusableSolution, existing.embedding);
        } catch (error) {
          if (error instanceof MongoMemoryUnavailableError) return { memoryId: '', reusedExistingKnowledge: false, memoryUnavailable: true };
          throw error;
        }
        if (updated !== undefined) {
          rejectSensitiveContent(updated.originalRequest);
          rejectSensitiveContent(updated.response);
          return { memoryId: updated.id, reusedExistingKnowledge: true };
        }
      }
      return { memoryId: existing.id, reusedExistingKnowledge: true };
    }
    const embedding = await this.embeddings.generate(prompt);
    let candidates: readonly LocalMemoryMatch[];
    try {
      candidates = await this.memory.findSimilar(embedding, context, { workspaceKey: saveWorkspaceKey, deduplication: provenance });
    } catch (error) {
      if (error instanceof MongoMemoryUnavailableError) return { memoryId: '', reusedExistingKnowledge: false, memoryUnavailable: true };
      throw error;
    }
    const duplicate = candidates.find((candidate) =>
      !containsSensitiveContent(candidate.knowledge.originalRequest)
      && !containsSensitiveContent(candidate.knowledge.response)
      && candidate.contextCompatible
      && candidate.similarity >= SEMANTIC_DEDUPLICATION_THRESHOLD
      && sameSaveScope(candidate.knowledge, provenance));
    if (duplicate !== undefined && this.memory.replace !== undefined) {
      this.assertWorkspace(expectedWorkspaceKey);
      if (this.memory.addExactAlias !== undefined) {
        await this.memory.addExactAlias(duplicate.knowledge.id, prompt, context, provenance);
      }
      let updated: LocalKnowledge | undefined;
      try {
        updated = await this.memory.replace(duplicate.knowledge.id, reusableSolution, embedding);
      } catch (error) {
        if (error instanceof MongoMemoryUnavailableError) return { memoryId: '', reusedExistingKnowledge: false, memoryUnavailable: true };
        throw error;
      }
      if (updated !== undefined) {
        rejectSensitiveContent(updated.originalRequest);
        rejectSensitiveContent(updated.response);
        return { memoryId: updated.id, reusedExistingKnowledge: true };
      }
    }
    let stored: LocalKnowledge;
    try {
      this.assertWorkspace(expectedWorkspaceKey);
      stored = await this.memory.save(sanitizedRequest, prompt, context, reusableSolution, embedding, provenance);
    } catch (error) {
      if (error instanceof MongoMemoryUnavailableError) return { memoryId: '', reusedExistingKnowledge: false, memoryUnavailable: true };
      throw error;
    }
    rejectSensitiveContent(stored.originalRequest);
    rejectSensitiveContent(stored.response);
    return { memoryId: stored.id, reusedExistingKnowledge: false };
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

  private assertWorkspace(expectedWorkspaceKey: string | undefined): void {
    if (expectedWorkspaceKey === undefined) return;
    const provider = this.projectContext as ProjectContextProvider & { currentWorkspaceKeys?: () => readonly string[] };
    const currentKeys = provider.currentWorkspaceKeys?.();
    if (currentKeys === undefined || !currentKeys.includes(expectedWorkspaceKey)) throw new WorkspaceChangedError();
  }
}

function validateSolution(value: string): string {
  const solution = value.trim();
  if (solution === '' || solution.length > 200_000) throw new Error('A solução deve ter entre 1 e 200.000 caracteres.');
  return solution;
}

function sameSaveScope(entry: LocalKnowledge, options: MemorySaveOptions): boolean {
  if (entry.provenance === undefined && options.provenance === 'MANUAL') return true;
  return memoryProvenance(entry) === options.provenance
    && memoryScope(entry) === options.scope
    && entry.workspaceKey === options.workspaceKey;
}
