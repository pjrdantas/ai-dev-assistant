import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadNliModel } from '../src/experimental/nli/nliModelLoader.js';

test('R8-08 loader does not download and reports missing local artifacts', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'r8-08-nli-')); await assert.rejects(() => loadNliModel(directory, { modelSha256: '0'.repeat(64), tokenizerSha256: '0'.repeat(64) }), /MODEL_NOT_FOUND/);
});

test('R8-08 loader rejects a local checksum mismatch before runtime initialization', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'r8-08-nli-')); await writeFile(join(directory, 'model.onnx'), 'synthetic'); await writeFile(join(directory, 'tokenizer.json'), '{}');
  await assert.rejects(() => loadNliModel(directory, { modelSha256: '0'.repeat(64), tokenizerSha256: '0'.repeat(64) }), /MODEL_INTEGRITY_FAILURE/);
});
