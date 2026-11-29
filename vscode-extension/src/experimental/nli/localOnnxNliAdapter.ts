import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import type { InferenceRequest, InferenceResult, SemanticInferenceAdapter, NliLabel } from './contracts.js';
import { DEFAULT_NLI_INFERENCE_CONFIGURATION, validateNliConfiguration, type NliInferenceConfiguration } from './nliInferenceConfiguration.js';
import { parseWorkerMessage, serializeWorkerRequest, type NliWorkerRequest, type NliWorkerResponse } from './nliWorkerProtocol.js';
import { InMemoryNliTelemetry, type NliTelemetrySink } from './nliInferenceTelemetry.js';

export type NliAdapterState = 'UNINITIALIZED' | 'INITIALIZING' | 'READY' | 'BUSY' | 'STOPPING' | 'FAILED' | 'BLOCKED' | 'DISPOSING' | 'DISPOSED';
export interface NliProcessListenerCounts { readonly message: number; readonly error: number; readonly exit: number; readonly disconnect: number; }
export interface NliProcess { send(request: NliWorkerRequest): void; kill(): void; onMessage(listener: (message: NliWorkerResponse) => void): () => void; onExit(listener: (code: number | null) => void): () => void; waitForExit(timeoutMs: number): Promise<boolean>; listenerCounts(): NliProcessListenerCounts; }
export type NliProcessFactory = (configuration: NliInferenceConfiguration) => NliProcess;
export interface LocalOnnxNliAdapterOptions { readonly configuration: NliInferenceConfiguration; readonly processFactory?: NliProcessFactory; readonly telemetry?: NliTelemetrySink; }

type PendingRequest = { readonly requestId: string; readonly timer: ReturnType<typeof setTimeout>; readonly resolve: (response: NliWorkerResponse) => void; readonly reject: (error: Error) => void; readonly removeAbort?: () => void; };

/** One dispatcher owns one worker generation and is the only IPC message listener. */
class WorkerDispatcher {
  private readonly pending = new Map<string, PendingRequest>();
  private readonly removeMessage: () => void;
  private readonly removeExit: () => void;
  private closed = false;

  public constructor(private readonly process: NliProcess) {
    this.removeMessage = process.onMessage((message) => this.handleMessage(message));
    this.removeExit = process.onExit(() => this.close('WORKER_CRASHED'));
  }

  public request(request: NliWorkerRequest, timeoutMs: number, signal?: AbortSignal): Promise<NliWorkerResponse> {
    if (this.closed) return Promise.reject(new Error('IPC_DISCONNECTED'));
    return new Promise((resolve, reject) => {
      const abort = () => this.finish(request.requestId, new Error(request.type === 'initialize' ? 'INITIALIZATION_CANCELLED' : request.type === 'infer' ? 'INFERENCE_CANCELLED' : 'DISPOSE_CANCELLED'));
      const timer = setTimeout(() => this.finish(request.requestId, new Error(request.type === 'initialize' ? 'INITIALIZATION_TIMEOUT' : request.type === 'infer' ? 'INFERENCE_TIMEOUT' : 'DISPOSE_TIMEOUT')), timeoutMs);
      this.pending.set(request.requestId, { requestId: request.requestId, timer, resolve, reject, removeAbort: signal ? () => signal.removeEventListener('abort', abort) : undefined });
      if (signal?.aborted) { abort(); return; } else signal?.addEventListener('abort', abort, { once: true });
      try { this.process.send(request); } catch { this.finish(request.requestId, new Error('IPC_SEND_FAILURE')); }
    });
  }

  public close(reason = 'IPC_DISCONNECTED'): void {
    if (this.closed) return;
    this.closed = true;
    this.removeMessage(); this.removeExit();
    for (const requestId of [...this.pending.keys()]) this.finish(requestId, new Error(reason));
  }
  public get pendingCount(): number { return this.pending.size; }
  public get activeTimerCount(): number { return this.pending.size; }

  private handleMessage(message: NliWorkerResponse): void {
    if (!this.closed && this.pending.has(message.requestId)) this.finish(message.requestId, undefined, message);
  }
  private finish(requestId: string, error?: Error, response?: NliWorkerResponse): void {
    const pending = this.pending.get(requestId); if (!pending) return;
    this.pending.delete(requestId); clearTimeout(pending.timer); pending.removeAbort?.();
    if (error) pending.reject(error); else if (response) pending.resolve(response); else pending.reject(new Error('INVALID_RESPONSE'));
  }
}

export class LocalOnnxNliAdapter implements SemanticInferenceAdapter {
  public readonly name = 'local-onnx-nli';
  public readonly version = 'r8-08-a';
  private state: NliAdapterState = 'UNINITIALIZED';
  private process: NliProcess | undefined;
  private dispatcher: WorkerDispatcher | undefined;
  private initialization: Promise<void> | undefined;
  private shutdownBarrier: Promise<boolean> | undefined;
  private disposePromise: Promise<void> | undefined;
  private activeRequest = false;
  private readonly configuration: NliInferenceConfiguration;
  private readonly telemetry: NliTelemetrySink;
  private readonly processFactory: NliProcessFactory;

  public constructor(options: LocalOnnxNliAdapterOptions) {
    validateNliConfiguration(options.configuration); this.configuration = options.configuration;
    this.telemetry = options.telemetry ?? new InMemoryNliTelemetry(); this.processFactory = options.processFactory ?? defaultProcessFactory;
  }
  public get currentState(): NliAdapterState { return this.state; }
  public get diagnostics() { return { pendingRequests: this.dispatcher?.pendingCount ?? 0, activeTimers: this.dispatcher?.activeTimerCount ?? 0, processListeners: this.process?.listenerCounts() ?? { message: 0, error: 0, exit: 0, disconnect: 0 }, workersActive: this.process ? 1 : 0 }; }
  public async infer(request: InferenceRequest, signal?: AbortSignal): Promise<InferenceResult> {
    const started = performance.now();
    if (this.state === 'DISPOSED' || this.state === 'DISPOSING') return this.unavailable(request, 'DISPOSED', started);
    if (this.activeRequest) return this.unavailable(request, 'WORKER_BUSY', started);
    if (!validRequest(request)) return this.unavailable(request, 'INVALID_INPUT', started);
    if (signal?.aborted) return this.unavailable(request, 'INFERENCE_CANCELLED', started);
    this.activeRequest = true; this.state = 'BUSY';
    try {
      await this.ensureReady(signal);
      if (signal?.aborted) return this.unavailable(request, 'INFERENCE_CANCELLED', started);
      const id = randomUUID(); const sent = performance.now();
      const response = await this.roundTrip({ version: 1, type: 'infer', requestId: id, evidence: request.evidence, requirement: request.requirement }, this.configuration.inferenceTimeoutMs, signal);
      if (response.type !== 'result') return this.unavailable(request, response.type === 'error' ? response.code : 'INVALID_OUTPUT', started);
      const confidence = Math.max(...response.probabilities); const sorted = [...response.probabilities].sort((a, b) => b - a);
      this.telemetry.record({ initializationMs: 0, tokenizationMs: response.tokenizationMs, inferenceMs: response.inferenceMs, ipcMs: performance.now() - sent, totalMs: performance.now() - started, coldStart: false, tokenCount: response.tokenCount, requests: 1, failures: 0, timeouts: 0, cancellations: 0, restarts: 0 });
      this.state = 'READY'; return { label: response.label, confidence, scoreMargin: (sorted[0] ?? 0) - (sorted[1] ?? 0), provenance: request.provenance, latencyMs: performance.now() - started, adapter: { name: this.name, version: this.version } };
    } catch (error) { const code = error instanceof Error ? error.message : 'WORKER_CRASHED'; this.state = code === 'WORKER_SHUTDOWN_UNCONFIRMED' ? 'BLOCKED' : 'FAILED'; const process = this.process; if (process) await this.invalidateWorker(process); return this.unavailable(request, code, started); }
    finally { this.activeRequest = false; if (this.state === 'BUSY') this.state = 'READY'; }
  }
  public async dispose(): Promise<void> {
    if (this.disposePromise) return this.disposePromise;
    this.disposePromise = this.performDispose(); return this.disposePromise;
  }
  private async performDispose(): Promise<void> {
    this.state = 'DISPOSING';
    const process = this.process;
    this.initialization = undefined;
    if (process) {
      const timeout = Math.min(5_000, this.configuration.inferenceTimeoutMs);
      let stopped = false;
      try {
        const ack = await this.dispatcher?.request({ version: 1, type: 'dispose', requestId: randomUUID() }, timeout);
        if (ack?.type === 'disposed' && ack.resourcesReleased === true) {
          stopped = await process.waitForExit(timeout);
        }
      } catch { /* A failed ACK or exit wait falls back to forced termination. */ }
      this.dispatcher?.close();
      this.dispatcher = undefined;
      if (!stopped) stopped = await this.stopWorker(process);
      if (!stopped) throw new Error('WORKER_SHUTDOWN_UNCONFIRMED');
      if (this.process === process) {
        this.process = undefined;
        this.shutdownBarrier = undefined;
        this.stoppingProcess = undefined;
      }
    }
    this.state = 'DISPOSED';
  }
  private stoppingProcess: NliProcess | undefined;
  private ensureReady(signal?: AbortSignal): Promise<void> { this.initialization ??= this.initialize(signal); return this.initialization; }
  private async initialize(signal?: AbortSignal): Promise<void> {
    if (this.shutdownBarrier && this.stoppingProcess) {
      const stopped = await this.shutdownBarrier;
      if (!stopped) {
        const confirmed = await this.stoppingProcess.waitForExit(5_000).catch(() => false);
        if (!confirmed) throw new Error('WORKER_SHUTDOWN_UNCONFIRMED');
      }
      this.shutdownBarrier = undefined;
      this.stoppingProcess = undefined;
      if (this.process) this.process = undefined;
    }
    if (signal?.aborted) throw new Error('INITIALIZATION_CANCELLED');
    this.state = 'INITIALIZING'; const process = this.processFactory(this.configuration); this.process = process; this.dispatcher = new WorkerDispatcher(process);
    try { const response = await this.dispatcher.request({ version: 1, type: 'initialize', requestId: randomUUID(), modelDirectory: this.configuration.modelDirectory, maxInputTokens: this.configuration.maxInputTokens }, this.configuration.initializationTimeoutMs, signal);
      if (response.type !== 'ready') throw new Error(response.type === 'error' ? response.code : 'INVALID_OUTPUT'); this.state = 'READY';
    } catch (error) { await this.invalidateWorker(process); this.initialization = undefined; throw error; }
  }
  private roundTrip(request: NliWorkerRequest, timeout: number, signal?: AbortSignal): Promise<NliWorkerResponse> { if (!this.dispatcher) return Promise.reject(new Error('WORKER_CRASHED')); return this.dispatcher.request(request, timeout, signal); }
  private async invalidateWorker(process: NliProcess): Promise<void> { if (this.process !== process) return; this.state = this.state === 'DISPOSING' ? 'DISPOSING' : 'STOPPING'; this.dispatcher?.close(); this.dispatcher = undefined; this.initialization = undefined; this.shutdownBarrier = this.stopWorker(process); const stopped = await this.shutdownBarrier; if (stopped && this.process === process) { this.process = undefined; this.shutdownBarrier = undefined; this.stoppingProcess = undefined; if (this.state === 'STOPPING') this.state = 'UNINITIALIZED'; } else if (this.state === 'STOPPING') this.state = 'BLOCKED'; }
  private stopWorker(process: NliProcess): Promise<boolean> { this.stoppingProcess = process; try { process.kill(); } catch { /* already exiting */ } const result = process.waitForExit(5_000); this.shutdownBarrier = result; return result; }
  private unavailable(request: InferenceRequest, reason: string, started: number): InferenceResult { const safeReason = /^[A-Z_]+$/.test(reason) ? reason : 'RUNTIME_UNAVAILABLE'; this.telemetry.record({ initializationMs: 0, tokenizationMs: 0, inferenceMs: 0, ipcMs: 0, totalMs: performance.now() - started, coldStart: false, tokenCount: 0, requests: 1, failures: 1, timeouts: safeReason.includes('TIMEOUT') ? 1 : 0, cancellations: safeReason.includes('CANCELLED') ? 1 : 0, restarts: 0, unavailableReason: safeReason }); return { label: 'UNAVAILABLE', provenance: request.provenance, latencyMs: performance.now() - started, adapter: { name: this.name, version: this.version } }; }
}

function validRequest(request: InferenceRequest): boolean { return typeof request.requirement === 'string' && request.requirement.length > 0 && typeof request.evidence === 'string' && request.evidence.length > 0 && request.requirement.length + request.evidence.length <= 1_000_000; }
function defaultProcessFactory(configuration: NliInferenceConfiguration): NliProcess { const child = spawn(configuration.nodeExecutable ?? process.execPath, [configuration.workerScript], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, NLI_MODEL_SHA256: configuration.modelSha256 ?? '', NLI_TOKENIZER_SHA256: configuration.tokenizerSha256 ?? '', NLI_SENTENCEPIECE_SHA256: configuration.sentencepieceSha256 ?? '' } }); return childProcessAdapter(child, configuration.maxMessageBytes); }
function childProcessAdapter(child: ChildProcessWithoutNullStreams, maxBytes: number): NliProcess { const listeners = new Set<(message: NliWorkerResponse) => void>(); const exits = new Set<(code: number | null) => void>(); let exited = false; const lineReader = createInterface({ input: child.stdout, crlfDelay: Infinity }); lineReader.on('line', (line) => { try { const message = parseWorkerMessage(line, maxBytes); [...listeners].forEach((listener) => listener(message)); } catch { [...exits].forEach((listener) => listener(null)); } }); child.on('close', (code) => { exited = true; [...exits].forEach((listener) => listener(code)); }); return { send: (request) => child.stdin.write(serializeWorkerRequest(request, maxBytes)), kill: () => { if (!child.killed && !exited) child.kill(); }, onMessage: (listener) => { listeners.add(listener); return () => listeners.delete(listener); }, onExit: (listener) => { exits.add(listener); return () => exits.delete(listener); }, waitForExit: (timeout) => new Promise((resolve) => { if (exited) return resolve(true); const timer = setTimeout(() => resolve(false), timeout); child.once('close', () => { clearTimeout(timer); resolve(true); }); }), listenerCounts: () => ({ message: listeners.size, error: child.listenerCount('error'), exit: exits.size, disconnect: 0 }) }; }
