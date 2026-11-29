/** Technology identified from the workspace manifests. */
export interface ProjectTechnology {
  readonly name: string;
  readonly version?: string;
}

/** Stable, serializable technology context used by knowledge lookup and persistence. */
export interface ProjectContext {
  readonly languages: readonly ProjectTechnology[];
  readonly frameworks: readonly ProjectTechnology[];
  readonly buildTool?: string;
}

/** Port implemented by an adapter that captures the current workspace context. */
export interface ProjectContextProvider {
  capture(workspaceKey?: string): Promise<ProjectContext | undefined>;
}
