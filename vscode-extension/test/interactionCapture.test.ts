import assert from 'node:assert/strict';
import test from 'node:test';
import { interactionFromUserPrompt, workspaceKey } from '../src/interactions/interactionCapture.js';
import { formatInteractionCorrelationMarker } from '../src/interactions/interactionCorrelation.js';

test('captura prompt literal, multilinha, acentos e sessões distintas sem ONNX', () => {
  const first = interactionFromUserPrompt({ hook_event_name: 'UserPromptSubmit', prompt: 'Olá\nExplique acentuação: ação', session_id: 'a', cwd: 'C:/projeto', timestamp: '2026-01-01T00:00:00.000Z' });
  const second = interactionFromUserPrompt({ hook_event_name: 'UserPromptSubmit', prompt: 'Olá\nExplique acentuação: ação', session_id: 'b', cwd: 'C:/projeto', timestamp: '2026-01-01T00:00:01.000Z' });
  assert.equal(first.originalRequest, 'Olá\nExplique acentuação: ação');
  assert.equal(first.status, 'PENDING');
  assert.equal(first.sessionId, 'a');
  assert.notEqual(first.interactionId, second.interactionId);
  assert.notEqual(first.sessionId, second.sessionId);
});

test('redige segredo sem persistir o prompt bruto', () => {
  const interaction = interactionFromUserPrompt({ hook_event_name: 'UserPromptSubmit', prompt: 'use ghp_abcdefghijklmnopqrstuvwxyz123456', session_id: 'a' });
  assert.equal(interaction.status, 'SKIPPED_SENSITIVE');
  assert.equal(interaction.originalRequest, '[REDACTED SENSITIVE PROMPT]');
});

test('preserva interactionId e decisão G1 do marcador e remove o marcador do prompt persistido', () => {
  const cwd = 'C:/projeto';
  const marker = formatInteractionCorrelationMarker({ interactionId: 'interaction-1', workspaceKey: workspaceKey(cwd)!, traceDecisionId: 'trace-1', classification: 'PARTIAL' });
  const interaction = interactionFromUserPrompt({ hook_event_name: 'UserPromptSubmit', prompt: `${marker}\n\nExplique a correção`, session_id: 'copilot-session', cwd });
  assert.equal(interaction.interactionId, 'interaction-1');
  assert.equal(interaction.originalRequest, 'Explique a correção');
  assert.equal(interaction.metadata?.traceDecisionId, 'trace-1');
  assert.equal(interaction.metadata?.decisionClassification, 'PARTIAL');
  assert.equal(interaction.workspaceKey, workspaceKey(cwd));
});

test('recusa correlação quando o workspace do marcador diverge do cwd do hook', () => {
  const marker = formatInteractionCorrelationMarker({ interactionId: 'interaction-2', workspaceKey: 'wrong-workspace', traceDecisionId: 'trace-2', classification: 'NONE' });
  const interaction = interactionFromUserPrompt({ hook_event_name: 'UserPromptSubmit', prompt: `${marker}\nPedido`, session_id: 'copilot-session', cwd: 'C:/projeto' });
  assert.equal(interaction.status, 'RESPONSE_UNAVAILABLE');
  assert.equal(interaction.metadata?.correlationStatus, 'WORKSPACE_MISMATCH');
});

test('25CO NONE e PARTIAL mantêm a correlação independente em sessões concorrentes', async () => {
  const cwd = 'C:/projeto';
  const key = workspaceKey(cwd)!;
  const cases = [{ id: 'interaction-none', session: 'session-none', classification: 'NONE' },
    { id: 'interaction-partial', session: 'session-partial', classification: 'PARTIAL' }] as const;
  const results = await Promise.all(cases.map(async ({ id, session, classification }) =>
    interactionFromUserPrompt({ hook_event_name: 'UserPromptSubmit', cwd, session_id: session,
      prompt: formatInteractionCorrelationMarker({ interactionId: id, workspaceKey: key, traceDecisionId: id, classification }) + '\nPedido técnico' })));
  for (const [index, record] of results.entries()) {
    assert.equal(record.interactionId, cases[index]?.id);
    assert.equal(record.sessionId, cases[index]?.session);
    assert.equal(record.metadata?.decisionClassification, cases[index]?.classification);
    assert.equal(record.workspaceKey, key);
    assert.equal(record.status, 'PENDING');
  }
});

test('25CO separa consultas e aceites locais de tentativas de captura em curso ou encerradas', async () => {
  const { summarizeInteractionStates } = await import('../src/infrastructure/mongo/mongoInteractionStore.js');
  const chat = (chatStatus: string, metadata: Readonly<Record<string, string>> = {}) =>
    ({ source: 'AI_DEV_ASSISTANT_CHAT', chatStatus, ...metadata });
  assert.deepEqual(summarizeInteractionStates([
    { status: 'PENDING', metadata: chat('RESULT') },
    { status: 'PENDING', metadata: chat('RESULT') },
    { status: 'PENDING', metadata: chat('ACCEPTED') },
    { status: 'PENDING', metadata: chat('APPLIED', { localAccepted: 'true' }) },
    { status: 'PENDING', metadata: chat('FORWARD_RESULT') },
    { status: 'PENDING', metadata: chat('FORWARDING') },
    { status: 'FAILED', metadata: chat('FAILED', { captureRequested: 'true' }) },
    { status: 'FAILED', metadata: chat('FAILED') },
    { status: 'COMPLETED', metadata: chat('FORWARD_RESULT', { captureSource: 'STOP_TRANSCRIPT' }) },
    { status: 'RESPONSE_UNAVAILABLE', metadata: chat('FORWARD_RESULT') },
  ]), { total: 10, localQueries: 3, localAccepted: 2, pending: 2, completed: 1, unavailable: 2 });
});
