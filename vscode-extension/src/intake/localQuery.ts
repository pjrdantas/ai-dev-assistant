import type { LocalMemoryService, MemorySearchResult } from '../knowledge/localMemoryService.js';

export interface LocalQueryPresenter {
  present(result: MemorySearchResult, request: string): Promise<LocalQueryAction>;
  presentError(error: unknown): Promise<void>;
}

export type LocalQueryAction = 'DONE' | 'EXECUTE_WITH_COPILOT' | 'COPY_FOR_COPILOT';

/** Runs a direct local lookup. It has no Copilot or model dependency by design. */
export class LocalQuery {
  public constructor(
    private readonly memory: Pick<LocalMemoryService, 'search'>,
    private readonly presenter: LocalQueryPresenter,
  ) {}

  public async run(request: string): Promise<LocalQueryAction | 'CANCELLED'> {
    if (request.trim() === '') return 'CANCELLED';
    try {
      const result = await this.memory.search(request, 'ORIGINAL');
      return this.presenter.present(result, request);
    } catch (error) {
      await this.presenter.presentError(error);
      return 'DONE';
    }
  }
}
