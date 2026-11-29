'use strict';
const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, writeFileSync, cpSync, rmSync, symlinkSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');

const file = process.argv[2];
if (!file) throw Error('PROBE_PATH_REQUIRED');
const fixture = mkdtempSync(path.join(tmpdir(), 'ads014-offline-'));
let alias;
try {
  const compiled = path.join(fixture, 'validation', 'src', 'experimental', 'nli');
  const original = path.join(fixture, 'project', 'node_modules');
  mkdirSync(compiled, { recursive: true });
  mkdirSync(original, { recursive: true });
  cpSync(file, path.join(compiled, 'ads014-worker-resolution-preflight.mjs'));
  writeFileSync(path.join(compiled, 'nliModelLoader.js'), '// fake loader - never executed\n');
  const run = (approved = original, args = []) => {
    const r = spawnSync(process.execPath, [path.join(compiled, 'ads014-worker-resolution-preflight.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, ADS014_APPROVED_NODE_MODULES: approved } });
    return { code: r.status, value: JSON.parse(r.stdout.trim()) };
  };
  let result = run();
  assert.equal(result.code, 3); assert.equal(result.value.status, 'BLOCKED');
  console.log('PASS 1: missing packages blocked before import');
  for (const [name, folder] of [['@huggingface/tokenizers', '@huggingface/tokenizers'], ['onnxruntime-web', 'onnxruntime-web']]) {
    const packageDir = path.join(original, folder);
    mkdirSync(packageDir, { recursive: true });
    writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ name, version: '1.0.0', type: 'module', exports: './index.js' }));
    writeFileSync(path.join(packageDir, 'index.js'), 'export default 1; // never imported\n');
  }
  result = run();
  assert.equal(result.code, 3); assert.equal(result.value.status, 'BLOCKED');
  console.log('PASS 2: modules elsewhere do not resolve from compiled loader directory');
  alias = path.join(fixture, 'validation', 'node_modules');
  try { symlinkSync(original, alias, 'dir'); } catch {
    execFileSync(process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', 'mklink', '/J', alias, original], { stdio: 'ignore' });
  }
  result = run();
  assert.equal(result.code, 0); assert.equal(result.value.status, 'READY_NOT_IMPORTED'); assert.equal(result.value.importsExecuted, 0);
  console.log('PASS 3: symlinked approved packages resolve without imports');
  const wrong = path.join(fixture, 'wrong'); mkdirSync(wrong);
  result = run(wrong); assert.equal(result.code, 3);
  console.log('PASS 4: physical root outside allowlist denied');
  result = run(path.join(fixture, 'missing')); assert.equal(result.code, 3); assert.equal(result.value.status, 'APPROVED_MODULE_ROOT_MISSING');
  console.log('PASS 5: missing approved root denied');
  result = run(original, ['--import-only']);
  assert.equal(result.code, 3);
  assert.equal(result.value.importsExecuted, 2);
  assert.equal(result.value.packages['@huggingface/tokenizers'].status, 'IMPORT_FAILED');
  writeFileSync(path.join(original, '@huggingface/tokenizers/index.js'), 'export class Tokenizer {}');
  writeFileSync(path.join(original, 'onnxruntime-web/index.js'), 'export const InferenceSession = { create() { throw Error("must never invoke"); } };');
  result = run(original, ['--import-only']);
  assert.equal(result.code, 0);
  assert.equal(result.value.status, 'IMPORTS_VERIFIED');
  assert.equal(result.value.importsExecuted, 2);
  console.log('ADS014_WORKER_RESOLUTION_OFFLINE: 7/7 PASS');
} finally {
  if (alias) { try { rmSync(alias, { force: true, recursive: false }); } catch { /* best effort link cleanup */ } }
  rmSync(fixture, { force: true, recursive: true });
}
