'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { createInterface } = require('node:readline');

const runner = process.argv[2];
const validation = process.argv[3];
if (!runner || !validation) throw new Error('RUNNER_AND_VALIDATION_REQUIRED');
const source = fs.readFileSync(runner, 'utf8');
const begin = source.indexOf('function supervisedFactory(configuration) {');
const end = source.indexOf('\nconst context =', begin);
assert(begin > 0 && end > begin, 'EXPECTED_FACTORY_BOUNDARY');
const factorySource = source.slice(begin, end);

class MockChild extends EventEmitter {
  constructor() { super(); this.pid = 42420; this.exitCode = null; this.killed = false; this.stdout = new PassThrough(); this.stderr = new PassThrough(); this.stdin = new PassThrough(); this.writes = 0; this.stdin.on('data', () => { this.writes++; }); }
  kill() { this.killed = true; return true; }
}

function makeFactory({ rssValue = 100, observeError, observeLimit, spawnChild = new MockChild() } = {}) {
  const calls = []; const mockChild = spawnChild;
  let currentRss = rssValue;
  const lab = { register(handle) { calls.push(['register', handle.generation, handle.pid]); }, observeRss(pid, generation, bytes) { calls.push(['observeRss', pid, generation, bytes]); if (observeError || (observeLimit !== undefined && bytes > observeLimit)) throw new Error(observeError ?? 'PILOT_MEMORY_LIMIT_EXCEEDED'); } };
  const gate = { beginHandle(handle) { calls.push(['beginHandle', handle.generation]); } };
  const context = { spawn() { return mockChild; }, createInterface, protocol: { serializeWorkerRequest: () => '{"synthetic":true}\n', parseWorkerMessage: () => ({}) }, process: { env: {}, execPath: '/approved/node' }, labRoot: '/approved/lab', labId: 'ADS014-LAB-F', owner: 'ADS-01', lab, gate, processes: [], generationNumber: 0, rss: () => currentRss === 'UNAVAILABLE' ? undefined : currentRss, rssAsync: async () => currentRss === 'UNAVAILABLE' ? undefined : currentRss, RSS_POLL_INTERVAL_MS: 10, Date, Promise, Set, Number, String, Error, Map, console, setTimeout, clearTimeout, setInterval, clearInterval };
  vm.createContext(context); vm.runInContext(factorySource + '\nthis.supervisedFactory = supervisedFactory;', context, { timeout: 1000 });
  const worker = context.supervisedFactory({ nodeExecutable: '/approved/node', workerScript: '/approved/mock.js', maxMessageBytes: 65536 });
  return { worker, mockChild, calls, setRss(value) { currentRss = value; } };
}

async function main() {
  { const { worker, mockChild } = makeFactory(); let notifications = 0; worker.onExit(() => notifications++); mockChild.emit('exit', 0, null); assert.equal(await worker.waitForExit(100), true); assert.equal(notifications, 1); }
  { const { worker, mockChild } = makeFactory(); let notifications = 0; worker.onExit(() => notifications++); mockChild.emit('error', new Error('synthetic crash')); mockChild.emit('exit', 1, null); assert.equal(await worker.waitForExit(100), true); assert.equal(notifications, 1); }
  { const { worker, mockChild } = makeFactory(); assert.equal(await worker.waitForExit(10), false); worker.kill(); assert.equal(mockChild.killed, true); }
  { const { worker, mockChild, calls } = makeFactory({ rssValue: 200, observeError: 'PILOT_MEMORY_LIMIT_EXCEEDED' }); assert.throws(() => worker.send({ type: 'initialize' }), /PILOT_MEMORY_LIMIT_EXCEEDED/); assert.equal(mockChild.writes, 0); assert.deepEqual(calls.find((x) => x[0] === 'observeRss'), ['observeRss', 42420, 'g1', 200]); }
  { const { worker, mockChild } = makeFactory({ rssValue: 'UNAVAILABLE' }); assert.throws(() => worker.send({ type: 'initialize' }), /RSS_MEASUREMENT_UNAVAILABLE/); assert.equal(mockChild.writes, 0); }
  { const { worker, mockChild, setRss } = makeFactory({ rssValue: 100, observeLimit: 150 }); worker.send({ type: 'initialize' }); setRss(200); await new Promise((resolve) => setTimeout(resolve, 35)); assert.equal(mockChild.killed, true); mockChild.emit('exit', null, 'SIGTERM'); assert.equal(await worker.waitForExit(100), true); }
  { const { worker, mockChild } = makeFactory(); let safeListenerCalled = 0; worker.onExit(() => { throw new Error('listener failure'); }); worker.onExit(() => { safeListenerCalled++; }); mockChild.emit('exit', 0, null); assert.equal(await worker.waitForExit(100), true); assert.equal(safeListenerCalled, 1); }
  const finalizeStart = source.indexOf('async function finalizePhase'); const finalizeEnd = source.indexOf('\nasync function runPhase', finalizeStart); const finalizeContext = { processes: [{}], gate: { async confirmHandleExit() { throw new Error('confirm failure'); } }, Error, Promise, console }; vm.createContext(finalizeContext); vm.runInContext(source.slice(finalizeStart, finalizeEnd) + '\nthis.finalizePhase = finalizePhase;', finalizeContext); let disposed = 0; await assert.rejects(() => finalizeContext.finalizePhase({ async dispose() { disposed++; throw new Error('dispose failure'); } }, 0), /ADAPTER_DISPOSE_FAILED\|EXIT_CONFIRMATION_FAILED/); assert.equal(disposed, 1);
  const controls = await import(require('node:url').pathToFileURL(`${validation}/src/experimental/nli/pilotLabControls.js`).href);
  const lab = new controls.PilotLabController({ labId: 'L', owner: 'ADS-01', allowedRoots: ['C:\\Projeto\\models'], modelDirectory: 'C:\\Projeto\\models\\pilot', maxMemoryBytes: 100, initializationTimeoutMs: 100, inferenceTimeoutMs: 100 });
  let killed = 0; let stopped = 0; lab.register({ pid: 10, generation: 'g1', labId: 'L', owner: 'ADS-01', kill: () => { killed++; }, waitForExit: async () => { stopped++; return true; } }); assert.deepEqual(await lab.cleanup(100), [10]); assert.equal(killed, 1); assert.equal(stopped, 1);
  const blocked = new controls.PilotLabController({ labId: 'L2', owner: 'ADS-01', allowedRoots: ['C:\\Projeto\\models'], modelDirectory: 'C:\\Projeto\\models\\pilot', maxMemoryBytes: 100, initializationTimeoutMs: 100, inferenceTimeoutMs: 100 }); let exit = false; blocked.register({ pid: 11, generation: 'g1', labId: 'L2', owner: 'ADS-01', kill: () => {}, waitForExit: async () => exit }); assert.deepEqual(await blocked.cleanup(10), []); assert.deepEqual(blocked.snapshot().registeredPids, [11]);
  assert.throws(() => new controls.PilotLabController({ labId: 'L3', owner: 'ADS-01', allowedRoots: ['C:\\Projeto\\models'], modelDirectory: 'C:\\Projeto\\models\\pilot', maxMemoryBytes: 100, initializationTimeoutMs: 100, inferenceTimeoutMs: 100 }).observeRss(99, 'wrong', 50), /RSS/);
  console.log('ADS-014-R6_SUPERVISOR_TESTS: 11/11 PASS');
}
main().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
