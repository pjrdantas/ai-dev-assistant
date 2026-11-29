import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadNliModel, type NliLoaderDependencies, type NliModelLoaderOptions } from '../src/experimental/nli/nliModelLoader.js';

const sha = (data: string) => createHash('sha256').update(data).digest('hex');
const session = { inputNames: ['input_ids', 'attention_mask'], outputNames: ['logits'] };
const fakeTokenizerModule = { Tokenizer: class { constructor(_json: unknown, _opts: unknown) {} encode() { return { ids: [1, 2] }; } } } as unknown as typeof import('@huggingface/tokenizers', { with: { 'resolution-mode': 'import' } });
const fakeRuntime = { InferenceSession: { create: async (_model: Uint8Array) => session } } as unknown as typeof import('onnxruntime-web', { with: { 'resolution-mode': 'import' } });
const validDependencies: NliLoaderDependencies = { importTokenizer: async () => fakeTokenizerModule, importOnnxRuntime: async () => fakeRuntime };

async function withSyntheticFiles(run: (directory: string, options: NliModelLoaderOptions) => Promise<void>, tokenizerText = '{"version":"synthetic"}'): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'ads014-diagnostic-'));
  try {
    await writeFile(join(directory, 'model.onnx'), 'synthetic-fake-onnx');
    await writeFile(join(directory, 'tokenizer.json'), tokenizerText);
    await run(directory, { modelSha256: sha('synthetic-fake-onnx'), tokenizerSha256: sha(tokenizerText) });
  } finally { await rm(directory, { recursive: true, force: true }); }
}

async function expectStage(code: string, deps: NliLoaderDependencies, tokenizerText?: string): Promise<void> {
  await withSyntheticFiles(async (directory, options) => {
    await assert.rejects(() => loadNliModel(directory, options, deps), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, code);
      assert.match(error.message, /^[A-Z_]+$/);
      assert.doesNotMatch(error.message, /[\\/]|[a-z]/);
      return true;
    });
  }, tokenizerText);
}

test('ADS014 diagnostic: synthetic dependency success without importing ONNX or reading real model', async () => {
  await withSyntheticFiles(async (directory, options) => {
    const result = await loadNliModel(directory, options, validDependencies);
    assert.equal(result.session, session);
    assert.equal(result.labelMap[0], 'ENTAILMENT');
    assert.equal(result.maxPositionEmbeddings, 514);
  });
});

test('ADS014 diagnostic: tokenizer module import failure has specific safe code', async () => {
  await expectStage('TOKENIZER_IMPORT_FAILURE', { ...validDependencies, importTokenizer: async () => { throw new Error('raw C:\\sensitive\\path'); } });
});
test('ADS014 diagnostic: ONNX runtime module import failure is not called TOKENIZER_FAILURE', async () => {
  await expectStage('ONNX_RUNTIME_IMPORT_FAILURE', { ...validDependencies, importOnnxRuntime: async () => { throw new Error('raw cwd and wasm'); } });
});
test('ADS014 diagnostic: malformed tokenizer JSON is isolated', async () => { await expectStage('TOKENIZER_JSON_FAILURE', validDependencies, '{invalid-json'); });
test('ADS014 diagnostic: tokenizer constructor failure is isolated', async () => {
  const badModule = { Tokenizer: class { constructor() { throw new Error('private tokenizer details'); } } } as unknown as typeof import('@huggingface/tokenizers', { with: { 'resolution-mode': 'import' } });
  await expectStage('TOKENIZER_CONSTRUCTION_FAILURE', { ...validDependencies, importTokenizer: async () => badModule });
});
test('ADS014 diagnostic: ONNX session creation failure is isolated', async () => {
  const badRuntime = { InferenceSession: { create: async () => { throw new Error('private ONNX runtime details'); } } } as unknown as typeof import('onnxruntime-web', { with: { 'resolution-mode': 'import' } });
  await expectStage('ONNX_SESSION_CREATE_FAILURE', { ...validDependencies, importOnnxRuntime: async () => badRuntime });
});
test('ADS014 diagnostic: incompatible ONNX input/output signature is isolated', async () => {
  const badRuntime = { InferenceSession: { create: async () => ({ inputNames: ['input_ids'], outputNames: [] }) } } as unknown as typeof import('onnxruntime-web', { with: { 'resolution-mode': 'import' } });
  await expectStage('ONNX_IO_MISMATCH', { ...validDependencies, importOnnxRuntime: async () => badRuntime });
});
test('ADS014 diagnostic: hash mismatch blocks imports and runtime creation', async () => {
  await withSyntheticFiles(async (directory, options) => {
    let called = false;
    await assert.rejects(() => loadNliModel(directory, { ...options, modelSha256: '0'.repeat(64) }, {
      importTokenizer: async () => { called = true; return fakeTokenizerModule; },
      importOnnxRuntime: async () => { called = true; return fakeRuntime; },
    }), /MODEL_INTEGRITY_FAILURE/);
    assert.equal(called, false);
  });
});
