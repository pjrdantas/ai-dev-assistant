import type { LocalEmbeddingProvider } from '../infrastructure/onnx/localEmbeddingProvider.js';
import type { ProjectContextProvider } from '../context/projectContextContracts.js';
import type { MemoryRepository } from './memoryRepository.js';
import type { MongoInteractionStore } from '../infrastructure/mongo/mongoInteractionStore.js';
import { MemoryResolver } from './memoryResolver.js';
import type { MemorySearchDiagnostic, MemorySearchDiagnosticSink, MemorySearchResult } from './memoryResolver.js';
import { MemoryWriter, SEMANTIC_DEDUPLICATION_THRESHOLD, WorkspaceChangedError } from './memoryWriter.js';
import type { MemorySaveResult } from './memoryWriter.js';

export type { MemorySearchDiagnostic, MemorySearchDiagnosticSink, MemorySearchResult } from './memoryResolver.js';

export { SEMANTIC_DEDUPLICATION_THRESHOLD, WorkspaceChangedError } from './memoryWriter.js';
export type { MemorySaveResult } from './memoryWriter.js';

/** Owns only local-memory decisions. It never selects or invokes a language model. */
export class LocalMemoryService {
  public constructor(
    private readonly memory: MemoryRepository,
    private readonly embeddings: LocalEmbeddingProvider,
    private readonly projectContext: ProjectContextProvider,
    private readonly onSearchDiagnostic?: MemorySearchDiagnosticSink,
    private readonly interactions?: Pick<MongoInteractionStore, 'findCompletedExact'> & Partial<Pick<MongoInteractionStore, 'findCompletedSimilar' | 'findUnindexedCompleted' | 'indexCompletedInteraction' | 'recordSearchEmbedding'>>,
    private readonly buildVersion = 'unknown',
  ) {
    this.resolver = new MemoryResolver(memory, embeddings, projectContext, onSearchDiagnostic, interactions, buildVersion);
    this.writer = new MemoryWriter(memory, embeddings, projectContext);
  }

  private readonly resolver: MemoryResolver;
  private readonly writer: MemoryWriter;

  public async search(request: string, queryKind: 'ORIGINAL' | 'SEMANTIC' = 'ORIGINAL'): Promise<MemorySearchResult> {
    return this.resolver.search(request, queryKind);
  }

  public async save(request: string, solution: string, expectedWorkspaceKey?: string): Promise<MemorySaveResult> {
    return this.writer.save(request, solution, expectedWorkspaceKey);
  }
}
