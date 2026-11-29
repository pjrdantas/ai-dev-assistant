import path from 'node:path';
import { lstat, realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';

import { planFingerprint, type ImplementationPlan, type WorkspaceInspection, type WorkspaceInspector } from './localImplementationPlanner.js';

export type AppliedFileStatus = 'CREATED' | 'FAILED' | 'SKIPPED' | 'BLOCKED';
export interface AppliedFile { readonly relativePath: string; readonly status: AppliedFileStatus; readonly reason?: string; }
export interface LocalImplementationResult { readonly status: 'APPLIED' | 'PARTIAL' | 'SKIPPED' | 'BLOCKED' | 'FAILED' | 'CANCELLED'; readonly files: readonly AppliedFile[]; readonly reasonCodes: readonly string[]; readonly copilotCalls: 0; readonly commandsExecuted: 0; }

export interface WorkspaceEditLike { createFile(uri: string, content: Uint8Array, options: { overwrite: false; ignoreIfExists: false }): void; }
export interface WorkspaceEditGateway { create(): WorkspaceEditLike; apply(edit: WorkspaceEditLike): Promise<boolean>; }
export interface LocalImplementationEnvironment {
  readonly currentWorkspaceRoot: () => string | undefined;
  readonly workspaceFolders: () => readonly string[];
  readonly isTrusted: () => boolean;
  readonly edits: WorkspaceEditGateway;
  readonly pathSafety?: PathSafety;
  readonly requirePresentedBinding?: boolean;
}
export interface PathSafety { validate(workspaceRoot: string, absolutePath: string): Promise<string | undefined>; }

/** Applies only a previously prepared plan, after a fresh deterministic revalidation. */
export class LocalImplementationExecutor {
  public constructor(private readonly inspector: WorkspaceInspector, private readonly environment: LocalImplementationEnvironment) {}

  public async apply(plan: ImplementationPlan, signal?: AbortSignal, expectedFingerprint?: string): Promise<LocalImplementationResult> {
    const rejected = (reasonCodes: readonly string[], status: LocalImplementationResult['status'] = 'BLOCKED'): LocalImplementationResult => ({ status, files: plan.files.map((file) => ({ relativePath: file.relativePath, status: status === 'SKIPPED' ? 'SKIPPED' : 'BLOCKED', reason: reasonCodes.join(', ') })), reasonCodes, copilotCalls: 0, commandsExecuted: 0 });
    if (signal?.aborted) return rejected(['CANCELLED'], 'CANCELLED');
    if (plan.eligibility !== 'READY_TO_APPLY' || plan.files.length === 0 || plan.snapshot === undefined) return rejected(['PLAN_NOT_READY'], 'SKIPPED');
    if ((this.environment.requirePresentedBinding || plan.binding) && (
      plan.binding?.profile !== 'CLAMP_JAVA_MAVEN_V1' || expectedFingerprint !== plan.snapshot.planSha256
    )) return rejected(['CLAMP_PREVIEW_BINDING_MISMATCH']);
    if (!this.environment.isTrusted()) return rejected(['WORKSPACE_NOT_TRUSTED']);
    const current = this.environment.currentWorkspaceRoot();
    if (current === undefined || !sameWorkspacePath(current, plan.workspaceRoot)) return rejected(['WORKSPACE_MISMATCH']);
    const folders = this.environment.workspaceFolders();
    if (folders.length !== 1 || !sameWorkspacePath(folders[0] ?? '', plan.workspaceRoot)) return rejected(['MULTI_ROOT_OR_WRONG_WORKSPACE']);
    if (planFingerprint(plan) !== plan.snapshot.planSha256) return rejected(['PLAN_INTEGRITY_MISMATCH']);
    const approvedFiles = plan.files.map(file => ({ ...file }));
    const inspection = await this.inspector.inspect(plan.workspaceRoot);
    if (signal?.aborted) return rejected(['CANCELLED'], 'CANCELLED');
    const snapshotReasons = snapshotMismatch(plan, inspection);
    if (snapshotReasons.length > 0) return rejected(snapshotReasons);
    const invalid = await this.validateFiles(plan);
    if (invalid.length > 0) return rejected(invalid);
    if (expectedFingerprint !== undefined && planFingerprint(plan) !== expectedFingerprint) return rejected(['CLAMP_PREVIEW_BINDING_MISMATCH']);

    const applied: AppliedFile[] = [];
    for (const file of approvedFiles) {
      if (signal?.aborted) return { status: applied.length === 0 ? 'CANCELLED' : 'PARTIAL', files: [...applied, ...remaining(plan, applied)], reasonCodes: ['CANCELLED'], copilotCalls: 0, commandsExecuted: 0 };
      const edit = this.environment.edits.create();
      try {
        edit.createFile(file.absolutePath, new TextEncoder().encode(file.content), { overwrite: false, ignoreIfExists: false });
        const success = await this.environment.edits.apply(edit);
        applied.push(success ? { relativePath: file.relativePath, status: 'CREATED' } : { relativePath: file.relativePath, status: 'FAILED', reason: 'WORKSPACE_EDIT_REJECTED' });
        if (!success) break;
      } catch (error) {
        applied.push({ relativePath: file.relativePath, status: 'FAILED', reason: error instanceof Error ? error.message : 'WORKSPACE_EDIT_FAILED' });
        break;
      }
    }
    const allCreated = applied.length === plan.files.length && applied.every((file) => file.status === 'CREATED');
    return { status: allCreated ? 'APPLIED' : applied.some((file) => file.status === 'CREATED') ? 'PARTIAL' : 'FAILED', files: [...applied, ...remaining(plan, applied)], reasonCodes: allCreated ? [] : ['PARTIAL_OR_FAILED_APPLICATION'], copilotCalls: 0, commandsExecuted: 0 };
  }

  private async validateFiles(plan: ImplementationPlan): Promise<string[]> {
    const reasons: string[] = [];
    const root = path.resolve(plan.workspaceRoot);
    for (const file of plan.files) {
      const normalized = file.relativePath.replaceAll('\\', '/');
      if (file.action !== 'CREATE' || normalized.startsWith('/') || normalized.includes('..') || path.resolve(root, normalized) !== path.resolve(file.absolutePath)) reasons.push(`INVALID_PATH:${file.relativePath}`);
      if (path.resolve(file.absolutePath) !== path.resolve(root, normalized)) reasons.push(`PATH_OUTSIDE_WORKSPACE:${file.relativePath}`);
      if (file.content.length === 0) reasons.push(`EMPTY_CONTENT:${file.relativePath}`);
      if (this.environment.pathSafety !== undefined) {
        const reason = await this.environment.pathSafety.validate(root, path.resolve(file.absolutePath));
        if (reason !== undefined) reasons.push(`${reason}:${file.relativePath}`);
      }
    }
    return [...new Set(reasons)];
  }
}

function snapshotMismatch(plan: ImplementationPlan, inspection: WorkspaceInspection): string[] {
  const expected = plan.snapshot!;
  const actualFiles = [...inspection.existingFiles].sort();
  const actualDirectories = [...inspection.conventionalDirectories].sort();
  const reasons: string[] = [];
  if (expected.pomSha256 !== sha256(inspection.pomXml ?? '')) reasons.push('POM_CHANGED');
  if (JSON.stringify(expected.existingFiles) !== JSON.stringify(actualFiles)) reasons.push('WORKSPACE_FILES_CHANGED');
  if (JSON.stringify(expected.conventionalDirectories) !== JSON.stringify(actualDirectories)) reasons.push('MAVEN_STRUCTURE_CHANGED');
  return reasons;
}
function sha256(value: string): string { return createHash('sha256').update(value).digest('hex'); }
function remaining(plan: ImplementationPlan, applied: readonly AppliedFile[]): AppliedFile[] { const done = new Set(applied.map((file) => file.relativePath)); return plan.files.filter((file) => !done.has(file.relativePath)).map((file) => ({ relativePath: file.relativePath, status: 'SKIPPED' as const, reason: 'NOT_ATTEMPTED' })); }

/** Rejects symlinks/junctions in the destination path and roots that resolve elsewhere. */
export class NodePathSafety implements PathSafety {
  public async validate(workspaceRoot: string, absolutePath: string): Promise<string | undefined> {
    try {
      const root = await realpath(workspaceRoot);
      let current = path.dirname(absolutePath);
      while (current !== path.dirname(current) && isWithin(workspaceRoot, current)) {
        try { if ((await lstat(current)).isSymbolicLink()) return 'SYMLINK_OR_JUNCTION'; } catch { /* missing destination parents are checked by their nearest existing ancestor */ }
        current = path.dirname(current);
      }
      const parent = await realpath(path.dirname(absolutePath));
      if (parent !== root && !parent.startsWith(`${root}${path.sep}`)) return 'PATH_RESOLVES_OUTSIDE_WORKSPACE';
      return undefined;
    } catch { return 'WORKSPACE_PATH_UNAVAILABLE'; }
  }
}
function isWithin(root: string, candidate: string): boolean { const relative = path.relative(path.resolve(root), path.resolve(candidate)); return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative)); }

/** Compares physical workspace paths using the host's filesystem semantics. */
export function sameWorkspacePath(left: string, right: string): boolean {
  const normalize = (value: string): string => {
    const resolved = path.resolve(value).replace(/[\\/]+$/, '');
    return process.platform === 'win32' ? resolved.toLocaleLowerCase('en-US') : resolved;
  };
  return normalize(left) === normalize(right);
}
