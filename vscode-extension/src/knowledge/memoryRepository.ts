import type { ProjectContext } from '../context/projectContextContracts.js';

export type MemoryProvenance = 'AUTO_PROMOTED' | 'MANUAL' | 'LEGACY';
export type MemoryScope = 'WORKSPACE' | 'SHARED' | 'LEGACY_UNSCOPED';

export interface MemoryLookupScope {
  /** Read-only selection options; lookup must never change reuse metrics. */
  readonly workspaceKey?: string;
  readonly includeLegacy?: boolean;
  readonly deduplication?: MemorySaveOptions;
}

export interface MemorySaveOptions {
  readonly provenance: Exclude<MemoryProvenance, 'LEGACY'>;
  readonly scope: Exclude<MemoryScope, 'LEGACY_UNSCOPED'>;
  readonly workspaceKey?: string;
  readonly originWorkspaceKey?: string;
}

export interface LocalKnowledge {
  readonly id: string;
  readonly originalRequest: string;
  readonly normalizedPrompt: string;
  /** Additional normalized exact identities that reuse this knowledge. */
  readonly exactPrompts?: readonly string[];
  readonly contextKey: string;
  readonly response: string;
  readonly createdAt: string;
  readonly lastUsedAt: string;
  /** Count of validated search consumptions only; saves, deduplication and lookups do not increment it. */
  readonly reuseCount: number;
  readonly updatedAt?: string;
  readonly revision?: number;
  readonly invalidatedAt?: string;
  readonly embedding?: readonly number[];
  readonly provenance?: MemoryProvenance;
  readonly scope?: MemoryScope;
  readonly workspaceKey?: string;
  readonly originWorkspaceKey?: string;
  readonly history?: readonly MemoryHistoryEntry[];
}

export interface MemoryHistoryEntry {
  readonly response: string;
  readonly embedding?: readonly number[];
  readonly updatedAt: string;
}

export interface LocalMemoryMatch {
  readonly knowledge: LocalKnowledge;
  readonly similarity: number;
  readonly contextCompatible: boolean;
}

/** Port used by knowledge/application services; implementations own persistence details. */
export interface MemoryRepository {
  findExact(normalizedPrompt: string, context: ProjectContext | undefined, lookup?: MemoryLookupScope): Promise<LocalKnowledge | undefined>;

  findSimilar(
    embedding: readonly number[],
    context: ProjectContext | undefined,
    lookup?: MemoryLookupScope,
  ): Promise<readonly LocalMemoryMatch[]>;

  registerReuse(id: string): Promise<LocalKnowledge | undefined>;

  /** Atomically claims an exact identity for an existing memory in the save scope. */
  addExactAlias?(id: string, normalizedPrompt: string, context: ProjectContext | undefined, options: MemorySaveOptions): Promise<LocalKnowledge>;

  save(
    originalRequest: string,
    normalizedPrompt: string,
    context: ProjectContext | undefined,
    response: string,
    embedding: readonly number[],
    options?: MemorySaveOptions,
  ): Promise<LocalKnowledge>;

  replace?(id: string, response: string, embedding?: readonly number[]): Promise<LocalKnowledge | undefined>;
  reconcileContext?(id: string, context: ProjectContext, workspaceKey: string): Promise<LocalKnowledge | undefined>;
}
