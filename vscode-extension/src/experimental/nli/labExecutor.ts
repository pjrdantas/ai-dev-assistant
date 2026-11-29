import { realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { PilotProcessHandle } from './pilotLabControls.js';

export interface PilotCasePlan {
  readonly caseId: string;
  readonly evidencePath: string;
  readonly requirementPath: string;
  readonly compatible: boolean;
}

export interface PilotRunPlan {
  readonly labId: string;
  readonly modelDirectory: string;
  readonly allowedRoots: readonly string[];
  readonly workerScript: string;
  readonly cwd: string;
  readonly nodeExecutable: string;
  readonly cases: readonly PilotCasePlan[];
}

export interface PilotCommand {
  readonly executable: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
}

export interface PilotExecutionResult {
  readonly status: 'BLOCKED' | 'DRY_RUN' | 'COMPLETED';
  readonly reason: string;
  readonly command: PilotCommand;
  readonly cases: readonly { readonly caseId: string; readonly status: 'SKIPPED_VERSION_INCOMPATIBLE' | 'WOULD_INFER' }[];
  readonly processSpawned: false;
}

export interface PilotDouble {
  readonly spawn?: (command: PilotCommand) => Promise<PilotProcessHandle>;
  readonly rss?: (pid: number) => Promise<number>;
}

export interface PilotRunnerOptions {
  readonly realInferenceAuthorized?: boolean;
  readonly maxMemoryBytes: number;
  readonly initializationTimeoutMs: number;
  readonly inferenceTimeoutMs: number;
}

function boundedPositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function physicalPath(candidate: string): string {
  if (!isAbsolute(candidate)) throw new Error('PATH_NOT_ABSOLUTE');
  try {
    return realpathSync.native(resolve(candidate));
  } catch {
    throw new Error('PATH_NOT_RESOLVED');
  }
}

function inside(candidate: string, roots: readonly string[]): boolean {
  return roots.some(root => {
    const rel = relative(root, candidate);
    return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel));
  });
}

/** Resolves physical paths, so symlink/junction escapes cannot pass a logical prefix check. */
export function verifyPhysicalPath(candidate: string, allowedRoots: readonly string[]): string {
  const resolvedCandidate = physicalPath(candidate);
  const resolvedRoots = allowedRoots.map(physicalPath);
  if (!inside(resolvedCandidate, resolvedRoots)) throw new Error('PATH_OUTSIDE_PHYSICAL_ALLOWLIST');
  return resolvedCandidate;
}

function checkedPath(candidate: string, roots: readonly string[], type: 'file' | 'directory'): string {
  const physical = verifyPhysicalPath(candidate, roots);
  const info = statSync(physical);
  if (type === 'file' ? !info.isFile() : !info.isDirectory()) throw new Error('INVALID_PILOT_PATH_KIND');
  return physical;
}

/** The pilot only supports the exact Node binary running this preflight. No PATH lookup. */
function checkedNodeExecutable(requested: string): string {
  const running = physicalPath(process.execPath);
  if (requested === 'node' || requested === 'node.exe') return running;
  const supplied = physicalPath(requested);
  if (supplied !== running) throw new Error('UNTRUSTED_NODE_EXECUTABLE');
  return running;
}

function checkedCases(cases: readonly PilotCasePlan[], roots: readonly string[]): readonly PilotCasePlan[] {
  if (!Array.isArray(cases) || !cases.length) throw new Error('INVALID_PILOT_CASES');
  const ids = new Set<string>();
  return Object.freeze(cases.map(item => {
    if (!item || typeof item.caseId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(item.caseId) || ids.has(item.caseId) || typeof item.compatible !== 'boolean') throw new Error('INVALID_PILOT_CASE');
    ids.add(item.caseId);
    return Object.freeze({
      caseId: item.caseId,
      evidencePath: checkedPath(item.evidencePath, roots, 'file'),
      requirementPath: checkedPath(item.requirementPath, roots, 'file'),
      compatible: item.compatible
    });
  }));
}

export class PilotGenerationGate {
  // Runtime-private state: an external caller must not forge an exit confirmation.
  #open = true;
  #pending: string | undefined;
  #pendingHandle: PilotProcessHandle | undefined;

  beginHandle(handle: PilotProcessHandle): void {
    if (!handle || typeof handle.generation !== 'string' || !handle.generation ||
      typeof handle.waitForExit !== 'function' ||
      this.#pending !== undefined || !this.#open) {
      throw new Error('PREVIOUS_GENERATION_NOT_CONFIRMED');
    }
    this.#pending = handle.generation;
    this.#pendingHandle = handle;
    this.#open = false;
  }

  async confirmHandleExit(timeoutMs: number): Promise<boolean> {
    const handle = this.#pendingHandle;
    if (!handle || !boundedPositive(timeoutMs)) throw new Error('EXIT_HANDLE_NOT_REGISTERED');
    const confirmed = await handle.waitForExit(timeoutMs);
    if (!confirmed) return false;
    if (this.#pendingHandle !== handle || this.#pending !== handle.generation) {
      throw new Error('EXIT_CONFIRMATION_MISMATCH');
    }
    this.#pending = undefined;
    this.#pendingHandle = undefined;
    this.#open = true;
    return true;
  }

  canStart(): boolean { return this.#open && this.#pending === undefined; }
}

/** Preparation-only runner. It never starts a worker unless a future explicit gate enables it. */
export class NliLaboratoryExecutor {
  private readonly options: PilotRunnerOptions;
  private readonly gate = new PilotGenerationGate();

  constructor(options: PilotRunnerOptions) {
    if (!boundedPositive(options.maxMemoryBytes) || !boundedPositive(options.initializationTimeoutMs) || !boundedPositive(options.inferenceTimeoutMs)) {
      throw new TypeError('INVALID_LAB_EXECUTOR_OPTIONS');
    }
    this.options = Object.freeze({ ...options, realInferenceAuthorized: options.realInferenceAuthorized === true });
  }

  private prepareValidated(plan: PilotRunPlan): { command: PilotCommand; cases: readonly PilotCasePlan[] } {
    if (!plan || typeof plan !== 'object' || !Array.isArray(plan.allowedRoots) || !plan.allowedRoots.length || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(plan.labId ?? '')) throw new Error('INVALID_PILOT_PLAN');
    const model = checkedPath(plan.modelDirectory, plan.allowedRoots, 'directory');
    const worker = checkedPath(plan.workerScript, plan.allowedRoots, 'file');
    const cwd = checkedPath(plan.cwd, plan.allowedRoots, 'directory');
    const node = checkedNodeExecutable(plan.nodeExecutable);
    const cases = checkedCases(plan.cases, plan.allowedRoots);
    const args: readonly string[] = Object.freeze([worker, '--lab-id', plan.labId, '--model-dir', model, '--max-memory-bytes', String(this.options.maxMemoryBytes)]);
    const command: PilotCommand = Object.freeze({
      executable: node,
      args,
      cwd,
      env: Object.freeze({
        ADS_NLI_REAL_EXECUTION: 'EXPLICITLY_DISABLED',
        ADS_NLI_INIT_TIMEOUT_MS: String(this.options.initializationTimeoutMs),
        ADS_NLI_INFERENCE_TIMEOUT_MS: String(this.options.inferenceTimeoutMs),
        ADS_NLI_NO_NETWORK: '1'
      })
    });
    return { command, cases };
  }

  /** All arguments are physically resolved; still NOT an authorization to spawn. */
  prepare(plan: PilotRunPlan): PilotCommand { return this.prepareValidated(plan).command; }

  /** Plan-only dry-run; no inference double or worker is invoked here. */
  async dryRun(plan: PilotRunPlan, doubles: PilotDouble = {}): Promise<PilotExecutionResult> {
    const { command, cases } = this.prepareValidated(plan);
    void doubles;
    return Object.freeze({
      status: 'DRY_RUN',
      reason: 'PLAN_ONLY_NO_PROCESS_SPAWN',
      command,
      cases: Object.freeze(cases.map(item => Object.freeze({caseId: item.caseId, status: item.compatible ? 'WOULD_INFER' as const : 'SKIPPED_VERSION_INCOMPATIBLE' as const}))),
      processSpawned: false
    });
  }

  async run(plan: PilotRunPlan, doubles: PilotDouble = {}): Promise<PilotExecutionResult> {
    const command = this.prepare(plan);
    void doubles;
    if (!this.options.realInferenceAuthorized) {
      return Object.freeze({ status: 'BLOCKED', reason: 'REAL_INFERENCE_NOT_AUTHORIZED', command, cases: Object.freeze([]), processSpawned: false });
    }
    throw new Error('REAL_INFERENCE_GATE_REQUIRES_HUMAN_REAUTHORIZATION');
  }

  generationGate(): PilotGenerationGate { return this.gate; }
}

export function retainHandleUntilExitConfirmed(handle: PilotProcessHandle, waitMs: number): Promise<boolean> {
  return handle.waitForExit(waitMs);
}
