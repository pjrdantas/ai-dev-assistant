import { spawn, execFile, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, readdirSync, statSync } from 'node:fs';
import { appendExecutionEvidence, readExecutionEvidence, summarizeFixtureJournal, verifyOwnedPidAbsent, writeExecutionReport } from './ads014-execution-evidence.mjs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const audit = process.env.ADS014_AUDIT ?? 'C:/Projeto/audit/ai-dev-assistant/ADS-014-R7';
const taskId = process.env.ADS014_TASK_ID ?? 'ADS-014-R7';
// This is an invocation guard, not proof of human authorization. The runner is
// only usable for the explicitly authorized R7 task and remains fail-closed by default.
if (taskId !== 'ADS-014-R7' || process.env.ADS014_HUMAN_AUTHORIZED !== 'ADS-014-R7') {
  throw new Error('REAL_SMOKE_REQUIRES_SEPARATE_HUMAN_AUTHORIZATION');
}
const validation = process.env.ADS014_VALIDATION ?? join(audit, 'validation');
const labRoot = resolve(audit, 'lab-F');
const modelDirectory = process.env.ADS014_MODEL_DIRECTORY ?? 'C:/Projeto/models/ai-dev-assistant/experimental-nli/multilingual-minilmv2-l6/0a71e92a985b6e1ad1828cf67ce9c459639c1dca';
const workerScript = join(validation, 'src/experimental/nli/nliInferenceWorker.js');
const executionId = randomUUID();
const runnerSourceSha256 = createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).digest('hex');
const manifestPath = process.env.ADS014_MODEL_MANIFEST ?? join(modelDirectory, 'MODEL_MANIFEST.json');
const modelManifest = JSON.parse(readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));
const hashes = Object.fromEntries(modelManifest.files.map((f) => [f.name, f.sha256]));
const execFileAsync = promisify(execFile);
const RSS_POLL_INTERVAL_MS = 250;
const outDir = join(audit, 'execution');
mkdirSync(outDir, { recursive: true });
mkdirSync(labRoot, { recursive: true });
const journalPath = join(outDir, `${executionId}-journal.ndjson`);
const telemetryPath = join(outDir, `${executionId}-telemetry.ndjson`);
const reportPath = join(outDir, `${executionId}-report.json`);
const journalContext = { executionId, taskId };

function hashTree(root) {
  const hash = createHash('sha256');
  const visit = (current, relativeRoot = '') => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const absolute = join(current, entry.name);
      const relativeName = join(relativeRoot, entry.name).replaceAll('\\', '/');
      if (entry.isDirectory()) visit(absolute, relativeName);
      else if (entry.isFile()) hash.update(relativeName).update('\0').update(readFileSync(absolute));
    }
  };
  visit(root);
  return hash.digest('hex');
}

function appendJournal(entry) {
  appendExecutionEvidence(journalPath, journalContext, entry);
}

const modules = async (relative) => import(pathToFileURL(join(validation, relative)).href);
const [{ LocalOnnxNliAdapter }, protocol, bridge, evidence, fixtures, batch, { PilotLabController }, { PilotGenerationGate }] = await Promise.all([
  modules('src/experimental/nli/localOnnxNliAdapter.js'),
  modules('src/experimental/nli/nliWorkerProtocol.js'),
  modules('src/experimental/nli/realNliBridge.js'),
  modules('src/experimental/evidence/adapters.js'),
  modules('test/fixtures/ads013-r1-pilot.js'),
  import(pathToFileURL(resolve('C:/Projeto/git/ai-dev-assistant/scripts/ads014-batch32.mjs')).href),
  modules('src/experimental/nli/pilotLabControls.js'),
  modules('src/experimental/nli/labExecutor.js'),
]);

const loaderDirectory = join(validation, 'src/experimental/nli');
const resolutionProbe = join(loaderDirectory, 'ads014-worker-resolution-preflight.mjs');
const approvedModules = process.env.ADS014_APPROVED_NODE_MODULES ?? join(validation, 'node_modules');
async function verifyWorkerResolution() {
  if (!existsSync(resolutionProbe) || !existsSync(join(loaderDirectory, 'nliModelLoader.js'))) throw new Error('WORKER_RESOLUTION_PREFLIGHT_MISSING');
  const { stdout } = await execFileAsync(process.execPath, [resolutionProbe, '--import-only'], { cwd: labRoot, encoding: 'utf8', timeout: 10_000, windowsHide: true, env: { ...process.env, ADS014_APPROVED_NODE_MODULES: approvedModules } });
  const result = JSON.parse(stdout.trim().split(/\r?\n/).at(-1) ?? '{}');
  if (result.status !== 'IMPORTS_VERIFIED' || result.importsExecuted !== 2) throw new Error(`WORKER_RESOLUTION_PREFLIGHT_${result.status ?? 'INVALID'}`);
  return result;
}
const resolutionPreflight = await verifyWorkerResolution();
const compiledTreeSha256 = hashTree(loaderDirectory);

const labId = 'ADS014-LAB-F';
const owner = 'ADS-01';
const MAX_RSS_BYTES = 3 * 1024 * 1024 * 1024;
const lab = new PilotLabController({ labId, owner, allowedRoots: [audit, validation, labRoot, modelDirectory], modelDirectory, maxMemoryBytes: MAX_RSS_BYTES, initializationTimeoutMs: 180000, inferenceTimeoutMs: 60000 });
const gate = new PilotGenerationGate();
const processes = [];
const unregisteredHandles = [];
let generationNumber = 0;
let fatalAbort = false;
let activeFixtureId;

function rss(pid) {
  try {
    const text = execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${pid} -ErrorAction Stop).WorkingSet64`], { encoding: 'utf8', timeout: 5000 }).trim();
    const value = Number(text);
    return Number.isSafeInteger(value) ? value : undefined;
  } catch { return undefined; }
}

async function rssAsync(pid) {
  try {
    const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${pid} -ErrorAction Stop).WorkingSet64`], { encoding: 'utf8', timeout: 5000, windowsHide: true });
    const value = Number(stdout.trim());
    return Number.isSafeInteger(value) ? value : undefined;
  } catch { return undefined; }
}

function supervisedFactory(configuration) {
  if (typeof fatalAbort !== 'undefined' && fatalAbort) throw new Error('FATAL_BATCH_ABORTED');
  if (!gate.canStart()) throw new Error('PREVIOUS_GENERATION_NOT_CONFIRMED');
  const generation = `g${++generationNumber}`;
  const child = spawn(configuration.nodeExecutable ?? process.execPath, [configuration.workerScript], {
    cwd: labRoot, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, NLI_MODEL_SHA256: configuration.modelSha256, NLI_TOKENIZER_SHA256: configuration.tokenizerSha256, NLI_SENTENCEPIECE_SHA256: configuration.sentencepieceSha256 ?? '' },
  });
  const requestFixtureIds = new Map();
  const requestStarted = new Map();
  let disposeRequestId;
  const record = { generation, pid: child.pid ?? -1, labId, owner, startedAt: new Date().toISOString(), stdout: [], stderr: [], exitCode: undefined, signal: undefined, exitConfirmed: false, rssBytes: [], requests: 0, initializeRequests: 0, inferRequests: 0, inferResultsReceived: 0, inferRequestsByFixture: {}, inferResultsByFixture: {}, failures: 0, rssUnavailable: 0, rssRejected: [], processErrors: 0, protocolErrors: 0, exitNotifications: 0 };
  processes.push(record);
  if (!child.pid) {
    child.once('error', () => {});
    appendExecutionEvidence(telemetryPath, journalContext, { type: 'SPAWN_FAILED', generation, labId, owner });
    throw new Error('PILOT_PID_UNAVAILABLE');
  }
  let resolveExit;
  const exited = new Promise((resolve) => { resolveExit = resolve; });
  const listeners = new Set(); const exits = new Set(); let done = false; let exitEventNotified = false; let safetyFailure;
  let watchdogTimer; let watchdogBusy = false; let stopWatchdog = () => {};
  const notifyExit = (code) => { if (exitEventNotified) return; exitEventNotified = true; record.exitNotifications++; for (const listener of [...exits]) { try { listener(code); } catch { record.exitListenerErrors = (record.exitListenerErrors ?? 0) + 1; } } };
  const markExit = (code, signal) => { if (done) return; done = true; record.exitCode = code; record.signal = signal; record.endedAt = new Date().toISOString(); record.exitConfirmed = true; stopWatchdog(); persist({ type: 'PROCESS_EXIT', code, signal }); notifyExit(code); resolveExit(true); };
  const handle = { pid: child.pid, generation, labId, owner, kill: () => { if (!done) child.kill(); }, waitForExit: async (timeoutMs) => { if (done) return true; let timer; const result = await Promise.race([exited, new Promise((r) => { timer = setTimeout(() => r(false), timeoutMs); })]); clearTimeout(timer); return result === true; } };
  const failClosed = (error) => { if (safetyFailure) return safetyFailure; safetyFailure = error instanceof Error ? error : new Error('LAB_SAFETY_FAILURE'); record.safetyFailure = safetyFailure.message; try { handle.kill(); } catch { record.killFailure = true; } void handle.waitForExit(10_000).then((confirmed) => { record.watchdogExitConfirmed = confirmed; if (!confirmed) record.exitConfirmationFailure = true; }); return safetyFailure; };
  const persist = (event) => {
    try {
      appendExecutionEvidence(telemetryPath, journalContext, { ...event, pid: child.pid, generation, labId, owner });
      return true;
    } catch (error) {
      record.evidenceWriteFailed = true;
      failClosed(new Error('TELEMETRY_PERSISTENCE_FAILURE', { cause: error }));
      return false;
    }
  };
  const observe = (value, source) => { if (value === undefined) { record.rssUnavailable++; throw failClosed(new Error('RSS_MEASUREMENT_UNAVAILABLE')); } try { lab.observeRss(child.pid, generation, value); } catch (error) { record.rssRejected.push(error instanceof Error ? error.message : 'RSS_OBSERVATION_REJECTED'); throw failClosed(error); } if (!persist({ type: 'RSS_SAMPLE', bytes: value, source, fixtureId: activeFixtureId })) throw safetyFailure; record.rssBytes.push(value); (record.rssObservations ??= []).push({ pid: child.pid, generation, labId, bytes: value, source, observedAt: new Date().toISOString() }); return value; };
  const watchdogPoll = async () => { if (done || safetyFailure || watchdogBusy) return; watchdogBusy = true; try { const value = await rssAsync(child.pid); if (!done) observe(value, 'watchdog'); } catch { /* fail-closed state is retained for send/cleanup */ } finally { watchdogBusy = false; } };
  watchdogTimer = setInterval(() => { void watchdogPoll(); }, RSS_POLL_INTERVAL_MS); watchdogTimer.unref?.(); stopWatchdog = () => { if (watchdogTimer) clearInterval(watchdogTimer); watchdogTimer = undefined; };
  child.once('close', markExit);
  child.once('error', () => { record.processErrors++; notifyExit(null); });
  try {
    if (!persist({ type: 'PROCESS_SPAWN' })) throw safetyFailure;
    lab.register(handle);
    gate.beginHandle(handle);
    if (!persist({ type: 'OWNERSHIP_REGISTERED' })) throw safetyFailure;
  } catch (error) {
    unregisteredHandles.push(handle);
    const failure = failClosed(safetyFailure ?? new Error('PROCESS_REGISTRATION_FAILURE', { cause: error }));
    persist({ type: 'PROCESS_CONTROL_FAILURE', reason: failure.message });
    throw failure;
  }
  void watchdogPoll();
  const reader = createInterface({ input: child.stdout, crlfDelay: Infinity });
  reader.on('line', (line) => { record.stdout.push(line); try { const message = protocol.parseWorkerMessage(line, configuration.maxMessageBytes); const fixtureId = requestFixtureIds.get(message.requestId); const started = requestStarted.get(message.requestId); const ipcRoundTripMs = started === undefined ? undefined : performance.now() - started; requestStarted.delete(message.requestId); if (message.type === 'disposed') { if (!disposeRequestId || message.requestId !== disposeRequestId) throw new Error('UNBOUND_DISPOSE_ACK'); if (!persist({ type: 'DISPOSE_ACK', requestId: message.requestId, resourcesReleased: message.resourcesReleased, ipcRoundTripMs })) return; record.disposeAcknowledged = true; } if (message.type === 'ready' && !persist({ type: 'WORKER_READY', requestId: message.requestId, ipcRoundTripMs })) return; if (message.type === 'result') { if (!persist({ type: 'INFERENCE_RESULT', fixtureId, requestId: message.requestId, label: message.label, probabilities: message.probabilities, tokenizationMs: message.tokenizationMs, inferenceMs: message.inferenceMs, ipcRoundTripMs, tokenCount: message.tokenCount })) return; record.inferResultsReceived++; if (fixtureId) record.inferResultsByFixture[fixtureId] = (record.inferResultsByFixture[fixtureId] ?? 0) + 1; } if (message.type === 'error') record.failures++; for (const listener of listeners) listener(message); } catch { record.protocolErrors++; failClosed(new Error('IPC_PROTOCOL_FAILURE')); notifyExit(null); } });
  child.stderr.on('data', (chunk) => record.stderr.push(String(chunk)));
  const processApi = { send(request) { if (safetyFailure) throw safetyFailure; observe(rss(child.pid), 'request'); record.requests++; const fixtureId = typeof activeFixtureId === 'string' ? activeFixtureId : undefined; requestFixtureIds.set(request.requestId, fixtureId); if (request.type === 'initialize') record.initializeRequests++; if (request.type === 'infer') { record.inferRequests++; if (fixtureId) record.inferRequestsByFixture[fixtureId] = (record.inferRequestsByFixture[fixtureId] ?? 0) + 1; } const line = protocol.serializeWorkerRequest(request, configuration.maxMessageBytes); if (request.type === 'dispose') { if (!persist({ type: 'DISPOSE_SENT', requestId: request.requestId })) throw safetyFailure; disposeRequestId = request.requestId; } requestStarted.set(request.requestId, performance.now()); child.stdin.write(line); }, kill: handle.kill, onMessage(listener) { listeners.add(listener); return () => listeners.delete(listener); }, onExit(listener) { exits.add(listener); return () => exits.delete(listener); }, waitForExit: handle.waitForExit, listenerCounts() { return { message: listeners.size, error: child.listenerCount('error'), exit: exits.size, disconnect: 0 }; } };
  return processApi;
}

const context = { workspaceId: 'W-ADS014-LAB-F', authorizedWorkspaceIds: ['W-ADS014-LAB-F'], asOf: '2026-11-19T12:00:00Z', policyVersion: 'r8-09-e.pilot.1', purpose: 'INFORMATIONAL' };
const makeInput = (fixture) => {
  const second = fixture.secondRequirement === 'NONE' ? [] : [{ id: 'B', text: fixture.language === 'pt-BR' ? 'O serviço registra um identificador de correlação.' : 'The service records a correlation identifier.', priority: 'MUST' }];
  const requirements = [{ id: 'A', text: fixture.hypothesis, priority: 'MUST' }, ...second];
  const records = [evidence.syntheticRecord('pilot', 'DOCUMENTATION', { id: fixture.evidenceId, requirementIds: ['A'], workspaceId: context.workspaceId, source: 'TEXTUAL', provenance: 'pilot-fixture', integrity: 'VALID', compatibility: fixture.compatibility, eligible: 'ELIGIBLE', validity: 'VALID', sufficiency: fixture.evidenceSufficiency }, fixture.premise, 'INFORMATIONAL', { policyVersion: context.policyVersion })];
  if (fixture.secondRequirement === 'SATISFIED') records.push(evidence.syntheticRecord('pilot', 'DOCUMENTATION', { id: 'E-B', requirementIds: ['B'], workspaceId: context.workspaceId, source: 'TEXTUAL', provenance: 'pilot-fixture', integrity: 'VALID', compatibility: 'COMPATIBLE', eligible: 'ELIGIBLE', validity: 'VALID', sufficiency: 'COMPLETE' }, 'The service records a correlation identifier.', 'INFORMATIONAL', { policyVersion: context.policyVersion }));
  const registry = new evidence.InMemoryEvidenceAdapterRegistry().register(new evidence.SyntheticEvidenceAdapter('pilot', 'DOCUMENTATION', records));
  return { input: { context, requirements, evidence: [], routing: requirements.map((r) => ({ requirementId: r.id, alternatives: [{ routeId: 'JAVA', domainClass: 'SUPPORTED', qualification: 'E', enablement: 'E', availability: 'E', compatibility: 'E' }] })) }, registry, provenance: { [fixture.evidenceId]: { caseId: fixture.id, dataset: fixture.dataset, datasetVersion: fixture.datasetVersion, language: fixture.language, domain: fixture.domain, evidenceSource: 'new-synthetic-pilot' } } };
};

function config() { return { modelDirectory, workerScript, nodeExecutable: process.execPath, initializationTimeoutMs: 180000, inferenceTimeoutMs: 60000, maxMessageBytes: 65536, maxInputTokens: 512, protocolVersion: 1, modelSha256: hashes['model.onnx'], tokenizerSha256: hashes['tokenizer.json'], sentencepieceSha256: hashes['sentencepiece.bpe.model'] }; }
async function finalizePhase(adapter, generationCountBefore) {
  const errors = [];
  try { await adapter.dispose(); } catch { errors.push('ADAPTER_DISPOSE_FAILED'); }
  finally {
    if (processes.length > generationCountBefore) {
      try {
        const confirmed = await gate.confirmHandleExit(10_000);
        if (!confirmed) errors.push('EXIT_CONFIRMATION_FAILED');
      } catch { errors.push('EXIT_CONFIRMATION_FAILED'); }
    }
  }
  if (errors.length) throw new Error(errors.join('|'));
}
async function runPhase(name, selected) {
  const counterSnapshot = () => new Map(processes.map((process) => [process.generation, { initializeRequests: process.initializeRequests, inferRequests: process.inferRequests, inferResultsReceived: process.inferResultsReceived, failures: process.failures }]));
  const counterDelta = (before, fixtureId) => processes.reduce((delta, process) => {
    const previous = before.get(process.generation) ?? { initializeRequests: 0, inferRequests: 0, inferResultsReceived: 0, failures: 0 };
    const byFixture = process.inferRequestsByFixture?.[fixtureId] ?? 0;
    const resultByFixture = process.inferResultsByFixture?.[fixtureId] ?? 0;
    delta.initializeRequests += process.initializeRequests - previous.initializeRequests;
    delta.inferRequests += byFixture;
    delta.inferResultsReceived += resultByFixture;
    delta.failures += process.failures - previous.failures;
    return delta;
  }, { initializeRequests: 0, inferRequests: 0, inferResultsReceived: 0, failures: 0 });
  const generationCountBefore = processes.length;
  const adapter = new LocalOnnxNliAdapter({ configuration: config(), processFactory: supervisedFactory });
  const started = performance.now(); const results = [];
  const journalWrite = typeof appendJournal === 'function' ? appendJournal : () => {};
  let index = 0;
  try {
    for (; index < selected.length; index++) {
      const fixture = selected[index];
      if (fixture.compatibility === 'INCOMPATIBLE') {
        journalWrite({ fixtureId: fixture.id, status: 'PREINFERENCE_REJECTED', inferenceCalls: 0, initializeRequests: 0, inferRequests: 0, inferResultsReceived: 0 });
        results.push({ id: fixture.id, family: fixture.family, language: fixture.language, expectedLabel: fixture.expectedLabel, eligibility: 'REJECTED_PREINFERENCE', observedLabel: 'NOT_ATTEMPTED', deterministicDecision: fixture.deterministicFallback, authorization: 'NOT_GRANTED', inferenceCalls: 0, assessments: [] });
        continue;
      }
      const built = makeInput(fixture);
      const countersBefore = counterSnapshot();
      activeFixtureId = fixture.id;
      let journalWritten = false;
      try {
        const result = await bridge.evaluateWithRealNliBridge(built.input, built.registry, adapter, { provenance: built.provenance, callTimeoutMs: 245000 });
        const assessment = result.snapshot.assessments.find((a) => a.evidenceId === fixture.evidenceId);
        const observedLabel = assessment?.label ?? 'UNAVAILABLE';
        const delta = counterDelta(countersBefore, fixture.id);
        const inferRequests = delta.inferRequests;
        const inferResultsReceived = delta.inferResultsReceived;
        const status = observedLabel === 'UNAVAILABLE' ? 'FAILED' : 'INFER_RESULT_RECEIVED';
        if (observedLabel === 'UNAVAILABLE') {
          journalWrite({ fixtureId: fixture.id, status, inferenceCalls: inferRequests, initializeRequests: delta.initializeRequests, inferRequests, inferResultsReceived, observedLabel, reasonCodes: assessment?.reasonCodes ?? [] });
          journalWritten = true;
          throw new Error('NLI_RESULT_UNAVAILABLE_ABORT_BATCH');
        }
        if (inferRequests !== 1 || inferResultsReceived !== 1) throw new Error('INFERENCE_TRACE_MISMATCH');
        journalWrite({ fixtureId: fixture.id, status, inferenceCalls: inferRequests, initializeRequests: delta.initializeRequests, inferRequests, inferResultsReceived, observedLabel, reasonCodes: assessment?.reasonCodes ?? [] });
        journalWritten = true;
        results.push({ id: fixture.id, family: fixture.family, language: fixture.language, expectedLabel: fixture.expectedLabel, observedLabel, eligibility: 'ELIGIBLE', deterministicDecision: result.decision.publicDecision, authorization: result.decision.executionAuthorization, inferenceCalls: inferRequests, inferResultsReceived, assessments: result.snapshot.assessments.map((a) => ({ status: a.status, label: a.label, confidence: a.confidence, scoreMargin: a.scoreMargin, latencyMs: a.latencyMs, reasonCodes: a.reasonCodes })) });
      } catch (error) {
        fatalAbort = true;
        const delta = counterDelta(countersBefore, fixture.id);
        if (!journalWritten) journalWrite({ fixtureId: fixture.id, status: 'FAILED', inferenceCalls: delta.inferRequests, initializeRequests: delta.initializeRequests, inferRequests: delta.inferRequests, inferResultsReceived: delta.inferResultsReceived, error: error instanceof Error ? error.message : 'PILOT_CASE_FAILED' });
        throw error;
      } finally {
        activeFixtureId = undefined;
      }
    }
  } catch (error) {
    fatalAbort = true;
    for (const remaining of selected.slice(index + 1)) journalWrite({ fixtureId: remaining.id, status: 'NOT_RUN_AFTER_ABORT', inferenceCalls: 0, initializeRequests: 0, inferRequests: 0, inferResultsReceived: 0, abortReason: error instanceof Error ? error.message : 'FATAL_BATCH_ABORT' });
    throw error;
  } finally { await finalizePhase(adapter, generationCountBefore); }
  return { name, durationMs: performance.now() - started, results };
}

const physical = [modelDirectory, workerScript, labRoot].map((p) => ({ path: p, exists: existsSync(p), realpath: existsSync(p) ? realpathSync(p) : undefined }));
const batchPlan = batch.prepareBatch32Plan(fixtures.ADS013_R1_PILOT_FIXTURES);
for (const fixture of fixtures.ADS013_R1_PILOT_FIXTURES) appendJournal({ fixtureId: fixture.id, status: 'PLANNED', inferenceCalls: 0, initializeRequests: 0, inferRequests: 0, inferResultsReceived: 0 });
let batchRun; let runError; let cleanup; let cleanupError; let unregisteredExitConfirmed = true;
try { batchRun = await runPhase('batch32', fixtures.ADS013_R1_PILOT_FIXTURES); }
catch (error) { runError = error instanceof Error ? error.message : 'PILOT_RUN_FAILED'; }
finally {
  try { cleanup = await lab.cleanup(10_000); } catch { cleanupError = 'LAB_CLEANUP_FAILED'; }
  try { const results = await Promise.all(unregisteredHandles.map((handle) => handle.waitForExit(10_000).catch(() => false))); unregisteredExitConfirmed = results.every(Boolean); } catch { unregisteredExitConfirmed = false; }
}
for (const record of processes) {
  record.pidAbsentAfterExit = verifyOwnedPidAbsent(record.pid, record.exitConfirmed);
  appendExecutionEvidence(telemetryPath, journalContext, { type: 'EXIT_VERIFICATION', pid: record.pid, generation: record.generation, labId, owner, exitConfirmed: record.exitConfirmed, pidAbsentAfterExit: record.pidAbsentAfterExit, exitCode: record.exitCode, signal: record.signal, safetyFailure: record.safetyFailure, evidenceWriteFailed: record.evidenceWriteFailed });
}
const processSafetyPassed = !cleanupError && unregisteredExitConfirmed && gate.canStart()
  && processes.every(p => p.pidAbsentAfterExit && p.disposeAcknowledged === true && p.exitCode === 0 && !p.signal && !p.processErrors && !p.protocolErrors && !p.safetyFailure && !p.exitConfirmationFailure && !p.evidenceWriteFailed)
  && lab.snapshot().registeredPids.length === 0;
appendExecutionEvidence(telemetryPath, journalContext, { type: 'CLEANUP_RESULT', labId, owner, processSafetyPassed, cleanupError, registeredPids: lab.snapshot().registeredPids });
const journal = readExecutionEvidence(journalPath);
const telemetry = readExecutionEvidence(telemetryPath);
const { finalJournal, journalSummary } = summarizeFixtureJournal(journal);
const batchPassed = processSafetyPassed && !!batchRun && batchRun.results.length === 32 && batchRun.results.filter((result) => result.eligibility === 'ELIGIBLE').length === 28 && batchRun.results.filter((result) => result.eligibility === 'REJECTED_PREINFERENCE').length === 4 && batchRun.results.every((result) => result.authorization === 'NOT_GRANTED') && finalJournal.length === 32 && finalJournal.filter((entry) => entry.status === 'INFER_RESULT_RECEIVED').length === 28 && finalJournal.filter((entry) => entry.status === 'PREINFERENCE_REJECTED').length === 4 && finalJournal.every((entry) => entry.status === 'INFER_RESULT_RECEIVED' || entry.status === 'PREINFERENCE_REJECTED') && finalJournal.reduce((sum, entry) => sum + entry.inferenceCalls, 0) === 28 && finalJournal.reduce((sum, entry) => sum + entry.inferResultsReceived, 0) === 28;
const firstError = processes.flatMap((p) => p.stdout).map((line) => { try { return JSON.parse(line); } catch { return undefined; } }).find((message) => message?.type === 'error');
const stageByCode = { MODEL_INTEGRITY_FAILURE: 'integrity verification', TOKENIZER_IMPORT_FAILURE: 'tokenizer import', ONNX_RUNTIME_IMPORT_FAILURE: 'ONNX runtime import', TOKENIZER_JSON_FAILURE: 'tokenizer JSON parsing', TOKENIZER_CONSTRUCTION_FAILURE: 'tokenizer construction', ONNX_SESSION_CREATE_FAILURE: 'InferenceSession creation', ONNX_IO_MISMATCH: 'ONNX I/O validation' };
const lastSuccessfulStage = firstError?.code === undefined ? (batchPassed ? 'session.run' : 'unknown') : ({ TOKENIZER_IMPORT_FAILURE: 'model/tokenizer hash verification', ONNX_RUNTIME_IMPORT_FAILURE: 'tokenizer import', TOKENIZER_JSON_FAILURE: 'tokenizer and runtime imports', TOKENIZER_CONSTRUCTION_FAILURE: 'tokenizer JSON parsing', ONNX_SESSION_CREATE_FAILURE: 'tokenizer construction', ONNX_IO_MISMATCH: 'InferenceSession creation' }[firstError.code] ?? 'unknown');
const report = { taskId, maxRssBytes: MAX_RSS_BYTES, trace: { executionId, runnerSourceSha256, compiledTreeSha256, resolutionPreflight, telemetryEntries: telemetry.length, journalEntries: journal.length, journalSummary, noRetry: true }, dataset: { ...batchPlan, taskId, executionId }, model: { id: modelManifest.model_id, revision: modelManifest.revision, hashes }, physical: physical.map(({ path: _, realpath: __, ...safe }) => safe), batch: batchRun ?? { name: 'batch32', status: 'FAILED_BEFORE_RESULT', error: runError }, batchPassed, processSafetyPassed, unregisteredExitConfirmed, runError, cleanup, cleanupError, firstError: firstError ? { code: firstError.code, publicMessage: firstError.message, stage: stageByCode[firstError.code] ?? 'unknown' } : undefined, lastSuccessfulStage, noRetry: true, processes: processes.map(({ stdout: _, stderr: __, ...safe }) => safe), lab: { labId, owner, active: lab.snapshot().active, registeredPids: lab.snapshot().registeredPids, generations: lab.snapshot().generations }, noProductiveEnablement: true, generatedAt: new Date().toISOString() };
writeExecutionReport(reportPath, () => ({ ...report, telemetry }));
console.log(JSON.stringify(report, null, 2));
if (!batchPassed) process.exitCode = firstError ? 3 : 2;
