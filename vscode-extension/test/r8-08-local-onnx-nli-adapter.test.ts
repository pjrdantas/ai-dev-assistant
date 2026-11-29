import assert from 'node:assert/strict';
import test from 'node:test';
import { LocalOnnxNliAdapter, type NliProcess } from '../src/experimental/nli/localOnnxNliAdapter.js';
import { softmax } from '../src/experimental/nli/nliInferenceWorker.js';

const request = { requirementId: 'synthetic-1', requirement: 'The service returns JSON.', evidence: 'The service returns JSON.', provenance: { caseId: 'synthetic', dataset: 'calibration' as const, language: 'en' as const, domain: 'test', evidenceSource: 'workspace-observation' as const } };
const configuration = { modelDirectory: 'synthetic-model', workerScript: 'synthetic-worker.js', initializationTimeoutMs: 100, inferenceTimeoutMs: 100, maxMessageBytes: 4096, maxInputTokens: 512, protocolVersion: 1 as const };

class FakeProcess implements NliProcess {
  private messages: Array<(message: any) => void> = [];
  private exits: Array<(code: number | null) => void> = [];
  public killed = false;
  public constructor(private readonly disposeMode: 'missing-ack' | 'natural' | 'exit-timeout' = 'missing-ack') {}
  public send(request: any): void {
    if (request.type === 'initialize') queueMicrotask(() => this.messages.forEach((listener) => listener({ version: 1, type: 'ready', requestId: request.requestId, inputNames: ['input_ids', 'attention_mask'], outputNames: ['logits'] })));
    if (request.type === 'infer') queueMicrotask(() => this.messages.forEach((listener) => listener({ version: 1, type: 'result', requestId: request.requestId, label: 'CONTRADICTION', probabilities: [0.1, 0.1, 0.8], tokenCount: 5, tokenizationMs: 1, inferenceMs: 2 })));
    if (request.type === 'dispose' && this.disposeMode !== 'missing-ack') {
      queueMicrotask(() => this.messages.forEach((listener) => listener({ version: 1, type: 'disposed', requestId: request.requestId, resourcesReleased: true })));
    }
  }
  public kill(): void { this.killed = true; this.exits.forEach((listener) => listener(null)); }
  public onMessage(listener: (message: any) => void): () => void { this.messages.push(listener); return () => { const index = this.messages.indexOf(listener); if (index >= 0) this.messages.splice(index, 1); }; }
  public onExit(listener: (code: number | null) => void): () => void { this.exits.push(listener); return () => { const index = this.exits.indexOf(listener); if (index >= 0) this.exits.splice(index, 1); }; }
  public waitForExit(): Promise<boolean> { return Promise.resolve(this.disposeMode !== 'exit-timeout' || this.killed); }
  public listenerCounts() { return { message: this.messages.length, error: 0, exit: this.exits.length, disconnect: 0 }; }
}

for (const mode of ['natural', 'missing-ack', 'exit-timeout'] as const) {
  test(`25CD dispose handles ${mode}`, async () => {
    const process = new FakeProcess(mode);
    const adapter = new LocalOnnxNliAdapter({ configuration, processFactory: () => process });
    await adapter.infer(request);
    await adapter.dispose();
    assert.equal(process.killed, mode !== 'natural');
    assert.equal(adapter.currentState, 'DISPOSED');
    assert.equal(adapter.diagnostics.workersActive, 0);
  });
}

class ControlledProcess implements NliProcess {
  private readonly messages: Array<(message: any) => void> = [];
  private readonly exits: Array<(code: number | null) => void> = [];
  public killed = false;
  public constructor(private readonly mode: 'init-hang' | 'infer-hang' | 'crash' | 'ready') {}
  public send(request: any): void {
    if (request.type === 'initialize' && this.mode !== 'init-hang') {
      queueMicrotask(() => this.messages.forEach((listener) => listener({ version: 1, type: 'ready', requestId: request.requestId, inputNames: ['input_ids'], outputNames: ['logits'] })));
    }
    if (request.type === 'infer' && this.mode === 'ready') {
      queueMicrotask(() => this.messages.forEach((listener) => listener({ version: 1, type: 'result', requestId: request.requestId, label: 'ENTAILMENT', probabilities: [0.9, 0.05, 0.05], tokenCount: 4, tokenizationMs: 1, inferenceMs: 2 })));
    }
    if (request.type === 'infer' && this.mode === 'crash') {
      queueMicrotask(() => this.exits.forEach((listener) => listener(17)));
    }
  }
  public kill(): void { this.killed = true; this.exits.forEach((listener) => listener(null)); }
  public onMessage(listener: (message: any) => void): () => void { this.messages.push(listener); return () => { const index = this.messages.indexOf(listener); if (index >= 0) this.messages.splice(index, 1); }; }
  public onExit(listener: (code: number | null) => void): () => void { this.exits.push(listener); return () => { const index = this.exits.indexOf(listener); if (index >= 0) this.exits.splice(index, 1); }; }
  public waitForExit(): Promise<boolean> { return Promise.resolve(true); }
  public listenerCounts() { return { message: this.messages.length, error: 0, exit: this.exits.length, disconnect: 0 }; }
}

test('R8-08 adapter initializes lazily once and preserves model label', async () => {
  let starts = 0; const process = new FakeProcess(); const adapter = new LocalOnnxNliAdapter({ configuration, processFactory: () => { starts += 1; return process; } });
  assert.equal(adapter.currentState, 'UNINITIALIZED'); const result = await adapter.infer(request); assert.equal(result.label, 'CONTRADICTION'); assert.equal(starts, 1); assert.equal(adapter.currentState, 'READY');
  await adapter.infer(request); assert.equal(starts, 1); await adapter.dispose(); await adapter.dispose(); assert.equal(adapter.currentState, 'DISPOSED');
});

test('R8-08 adapter returns controlled unavailable for invalid input and busy worker', async () => {
  const process = new FakeProcess(); const adapter = new LocalOnnxNliAdapter({ configuration, processFactory: () => process });
  const invalid = await adapter.infer({ ...request, evidence: '' }); assert.equal(invalid.label, 'UNAVAILABLE');
  const first = adapter.infer(request); const second = await adapter.infer(request); assert.equal(second.label, 'UNAVAILABLE'); await first; await adapter.dispose();
});

test('R8-08 softmax is stable and rejects non-finite logits', () => { const values = softmax([1000, 999, 998]); assert.ok(Math.abs(values.reduce((a, b) => a + b, 0) - 1) < 1e-12); assert.throws(() => softmax([0, Number.NaN]), /INVALID_OUTPUT/); });

test('R8-08-C keeps one dispatcher listener and clears it on dispose', async () => {
  const process = new FakeProcess();
  const adapter = new LocalOnnxNliAdapter({ configuration, processFactory: () => process });
  for (let index = 0; index < 1_000; index += 1) {
    const result = await adapter.infer({ ...request, requirementId: `synthetic-${index}` });
    assert.equal(result.label, 'CONTRADICTION');
    assert.equal(adapter.diagnostics.pendingRequests, 0);
    assert.equal(adapter.diagnostics.activeTimers, 0);
    assert.equal(adapter.diagnostics.processListeners?.message, 1);
    assert.equal(adapter.diagnostics.processListeners?.exit, 1);
  }
  await adapter.dispose();
  assert.equal(adapter.diagnostics.pendingRequests, 0);
  assert.equal(adapter.diagnostics.activeTimers, 0);
  assert.equal(adapter.diagnostics.processListeners?.message, 0);
  assert.equal(adapter.diagnostics.processListeners?.exit, 0);
});

test('R8-08-E propagates cancellation during initialization and avoids spawning when already aborted', async () => {
  let starts = 0;
  const process = new ControlledProcess('init-hang');
  const adapter = new LocalOnnxNliAdapter({ configuration, processFactory: () => { starts += 1; return process; } });
  const controller = new AbortController();
  const pending = adapter.infer(request, controller.signal);
  controller.abort();
  const cancelled = await pending;
  assert.equal(cancelled.label, 'UNAVAILABLE');
  assert.equal(process.killed, true);
  assert.equal(adapter.diagnostics.pendingRequests, 0);
  assert.equal(adapter.diagnostics.activeTimers, 0);

  const alreadyAborted = new AbortController();
  alreadyAborted.abort();
  const noSpawn = new LocalOnnxNliAdapter({ configuration, processFactory: () => { starts += 1; return process; } });
  const before = starts;
  const result = await noSpawn.infer(request, alreadyAborted.signal);
  assert.equal(result.label, 'UNAVAILABLE');
  assert.equal(starts, before);
});

test('R8-08-E resets initialization and recovers after an inference timeout', async () => {
  let starts = 0;
  const adapter = new LocalOnnxNliAdapter({ configuration: { ...configuration, inferenceTimeoutMs: 10 }, processFactory: () => new ControlledProcess(starts++ === 0 ? 'infer-hang' : 'ready') });
  const failed = await adapter.infer(request);
  assert.equal(failed.label, 'UNAVAILABLE');
  const recovered = await adapter.infer(request);
  assert.equal(recovered.label, 'ENTAILMENT');
  assert.equal(starts, 2);
  assert.equal(adapter.diagnostics.pendingRequests, 0);
  assert.equal(adapter.diagnostics.activeTimers, 0);
  await adapter.dispose();
});

test('R8-08-E recovers after an unexpected worker exit without accepting stale responses', async () => {
  let starts = 0;
  const adapter = new LocalOnnxNliAdapter({ configuration, processFactory: () => new ControlledProcess(starts++ === 0 ? 'crash' : 'ready') });
  const failed = await adapter.infer(request);
  assert.equal(failed.label, 'UNAVAILABLE');
  const recovered = await adapter.infer(request);
  assert.equal(recovered.label, 'ENTAILMENT');
  assert.equal(starts, 2);
  assert.equal(adapter.diagnostics.pendingRequests, 0);
  assert.equal(adapter.diagnostics.activeTimers, 0);
  await adapter.dispose();
});
