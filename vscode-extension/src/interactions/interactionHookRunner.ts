import { MongoClient } from 'mongodb';
import { appendFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readUtf8WithinLimit } from '../shared/boundedInput.js';

import { interactionFromUserPrompt, workspaceKey, UserPromptSubmitInput } from './interactionCapture.js';
import { TranscriptResponseExtractor } from './transcriptResponseExtractor.js';
import { loadMongoHookConfiguration, MongoHookConfigurationError } from '../infrastructure/mongo/mongoHookConfiguration.js';
import { containsSensitiveContent } from '../security/sensitiveContent.js';

export const MAX_STDIN_BYTES = 1 * 1024 * 1024;

interface StopInput { readonly hook_event_name: 'Stop'; readonly cwd?: string; readonly session_id?: string; readonly transcript_path?: string; readonly timestamp?: string | number; }

interface CopilotHookInput {
  readonly hook_event_name?: unknown;
  readonly sessionId?: unknown;
  readonly session_id?: unknown;
  readonly prompt?: unknown;
  readonly cwd?: unknown;
  readonly timestamp?: unknown;
  readonly transcriptPath?: unknown;
  readonly transcript_path?: unknown;
}

type NormalizedHookInput = UserPromptSubmitInput | StopInput;

type DiagnosticValue = string | number | boolean | null;

let diagnosticHome: string | undefined;
const nodeEntryMs = Date.now();
const invokedMs = Number(process.env.AI_DEV_ASSISTANT_HOOK_INVOKED_MS);
const rawRunId = process.env.AI_DEV_ASSISTANT_HOOK_RUN_ID;
const runId = rawRunId && /^[a-f0-9-]{36}$/i.test(rawRunId) ? rawRunId : undefined;

async function diagnostic(code: string, details: Readonly<Record<string, DiagnosticValue>> = {}): Promise<void> {
  const record = JSON.stringify({ timestamp: new Date().toISOString(), code, runId, ...details });
  if (diagnosticHome === undefined) {
    process.stderr.write(`AI Dev Assistant diagnostic unavailable: ${code}\n`);
    return;
  }
  try {
    const diagnosticsDirectory = join(diagnosticHome, '.copilot', 'ai-dev-assistant');
    await appendFile(join(diagnosticsDirectory, 'hook-diagnostics.jsonl'), `${record}\n`, { encoding: 'utf8' });
  } catch {
    process.stderr.write(`AI Dev Assistant diagnostic unavailable: ${code}\n`);
  }
}

async function main(): Promise<void> {
  const timings: Record<string, DiagnosticValue> = {
    nodeStartupMs: Number.isSafeInteger(invokedMs) && invokedMs > 0 ? Math.max(0, nodeEntryMs - invokedMs) : null,
    nodeUptimeAtEntryMs: Math.round(process.uptime() * 1000),
  };
  try {
    diagnosticHome = process.env.USERPROFILE ?? homedir();
    const input = normalizeHookInput(JSON.parse(await readStdin()) as CopilotHookInput);
    timings.inputMs = Date.now() - nodeEntryMs;
    if (input === undefined) {
      await diagnostic('HOOK_INPUT_UNSUPPORTED');
      return;
    }
    await diagnostic(input.hook_event_name === 'UserPromptSubmit' ? 'HOOK_USER_PROMPT_SUBMITTED' : 'HOOK_AGENT_STOP', {
      sessionId: input.session_id ?? null,
      transcriptPathPresent: input.hook_event_name === 'Stop' && input.transcript_path !== undefined,
    });
    timings.event = input.hook_event_name;
    const workspace = workspaceKey(input.cwd);
    if (workspace === undefined || !input.session_id) return;
    const configurationPath = mongoConfigurationArgument();
    const configuration = await loadMongoHookConfiguration(configurationPath);
    const client = new MongoClient(configuration.uri, { serverSelectionTimeoutMS: 1_500, connectTimeoutMS: 1_500, appName: 'AI Dev Assistant Hook' });
    try {
      const connecting = Date.now();
      try { await client.connect(); } finally { timings.mongoConnectMs = Date.now() - connecting; }
      const interactions = client.db(configuration.database).collection('interactions');
      const activeCapture = {
        sessionId: input.session_id, workspaceKey: workspace, status: 'PENDING',
        'metadata.source': 'AI_DEV_ASSISTANT_CHAT',
        'metadata.correlationVersion': '1',
        'metadata.captureArmed': 'true',
      };
      if (input.hook_event_name === 'UserPromptSubmit') {
        if (typeof input.prompt !== 'string') {
          await diagnostic('USER_PROMPT_MISSING');
          return;
        }
        const correlating = Date.now();
        const interaction = interactionFromUserPrompt(input);
        timings.correlateMs = Date.now() - correlating;
        const persisting = Date.now();
        const correlationPresent = interaction.metadata?.correlationVersion === '1';
        const keepBinding = correlationPresent && interaction.status === 'PENDING';
        await interactions.updateMany(
          { ...activeCapture, ...(keepBinding ? { interactionId: { $ne: interaction.interactionId } } : {}) },
          { $unset: { 'metadata.captureArmed': '' } },
        );
        timings.disarmMs = Date.now() - persisting;
        if (!correlationPresent) {
          await diagnostic('CORRELATION_MARKER_MISSING', {
            interactionId: interaction.interactionId,
            workspaceKey: interaction.workspaceKey ?? null,
          });
          return;
        }
        if (interaction.metadata?.correlationStatus === 'WORKSPACE_MISMATCH') {
          await diagnostic('CORRELATION_WORKSPACE_MISMATCH', {
            interactionId: interaction.interactionId,
            workspaceKey: interaction.workspaceKey ?? null,
          });
          return;
        }
        if (input.session_id === undefined || interaction.workspaceKey === undefined) {
          await diagnostic('USER_PROMPT_SESSION_OR_WORKSPACE_MISSING');
          return;
        }
        if (interaction.status !== 'PENDING') return;
        const interactionId = interaction.interactionId;
        const metadata = interaction.metadata;
        const interactionMutableFields = {
          sessionId: interaction.sessionId,
          ...(interaction.workspaceKey === undefined ? {} : { workspaceKey: interaction.workspaceKey }),
          ...(interaction.cwd === undefined ? {} : { cwd: interaction.cwd }),
        };
        const metadataUpdates = Object.fromEntries(
          Object.entries(metadata ?? {}).filter(([key]) => key !== 'source').map(([key, value]) => [`metadata.${key}`, value]),
        );
        const binding = Date.now();
        const promptWrite = await interactions.updateOne(
          {
            interactionId,
            workspaceKey: interaction.workspaceKey,
            status: 'PENDING',
            'metadata.source': 'AI_DEV_ASSISTANT_CHAT',
            sessionId: { $in: ['chat:' + interaction.workspaceKey, interaction.sessionId] },
          },
          {
            // A correlated hook updates only the existing chat-owned record. It
            // never creates a second generic interaction from the positional prompt.
            $set: { ...interactionMutableFields, ...metadataUpdates, 'metadata.captureArmed': 'true' },
          },
          { upsert: false },
        );
        timings.bindMs = Date.now() - binding;
        await diagnostic('MONGO_USER_PROMPT_UPDATE', {
          interactionId,
          workspaceKey: interaction.workspaceKey ?? null,
          correlationPresent,
          traceDecisionPresent: interaction.metadata?.traceDecisionId !== undefined,
          matched: promptWrite.matchedCount,
          modified: promptWrite.modifiedCount,
          upserted: promptWrite.upsertedCount,
        });
        if (promptWrite.matchedCount === 0) await diagnostic('MONGO_USER_PROMPT_NO_MATCH', { interactionId });
        return;
      }
      if (input.session_id === undefined) {
        await diagnostic('AGENT_STOP_SESSION_MISSING');
        return;
      }
      const pending = await interactions.find(activeCapture, { projection: { interactionId: 1 } }).limit(2).toArray();
      if (pending.length !== 1 || typeof pending[0]?.interactionId !== 'string') return;
      const extracted = await new TranscriptResponseExtractor().extractFinalAssistantResponse(input.transcript_path, { interactionId: pending[0].interactionId, workspaceKey: workspace });
      await diagnostic(input.transcript_path === undefined ? 'TRANSCRIPT_PATH_MISSING' : 'TRANSCRIPT_PATH_PRESENT');
      await diagnostic(`TRANSCRIPT_READ_${extracted.readStatus}`, { structure: extracted.structure });
      await diagnostic(`TRANSCRIPT_FORMAT_${extracted.structure}`);
      await diagnostic(extracted.kind === 'FOUND' ? 'TRANSCRIPT_EXTRACTION_FOUND' : 'TRANSCRIPT_EXTRACTION_FAILED', {
        reason: extracted.kind === 'UNAVAILABLE' ? extracted.reason : null,
      });
      await diagnostic('TRANSCRIPT_INSPECTION', {
        transcriptPathPresent: input.transcript_path !== undefined,
        readStatus: extracted.readStatus,
        structure: extracted.structure,
        extractionKind: extracted.kind,
        extractionReason: extracted.kind === 'UNAVAILABLE' ? extracted.reason : null,
      });
      const completedAt = input.timestamp === undefined ? new Date() : new Date(input.timestamp);
      const safeResponse = extracted.kind === 'FOUND' && !containsSensitiveContent(extracted.response)
        ? extracted.response
        : undefined;
      const exactUpdate = safeResponse !== undefined && extracted.kind === 'FOUND'
        ? { $set: { status: 'COMPLETED', response: safeResponse, completedAt, promotionStatus: 'PENDING', 'metadata.captureSource': 'STOP_TRANSCRIPT', 'metadata.responseProvenance': 'COPILOT_FINAL_ANSWER_V1', 'metadata.responseTurnId': extracted.provenance.turnId, 'metadata.responseInteractionId': extracted.provenance.interactionId, 'metadata.responseMessageId': extracted.provenance.messageId } }
        : { $set: { status: 'RESPONSE_UNAVAILABLE', completedAt, promotionStatus: 'SKIPPED', promotionReason: extracted.kind === 'FOUND' ? 'SENSITIVE_RESPONSE' : extracted.reason, 'metadata.captureSource': 'STOP_TRANSCRIPT' }, $unset: { response: '' } };
      const saving = Date.now();
      const updated = await interactions.findOneAndUpdate({ ...activeCapture, interactionId: pending[0].interactionId }, exactUpdate, { returnDocument: 'after' });
      timings.saveResponseMs = Date.now() - saving;
      await diagnostic(updated === null ? 'MONGO_RESPONSE_UPDATE_FAILED' : 'MONGO_RESPONSE_UPDATE_OK', {
        interactionId: pending[0].interactionId,
        sessionId: input.session_id,
        finalStatus: safeResponse === undefined ? 'RESPONSE_UNAVAILABLE' : 'COMPLETED',
      });
    } finally { await client.close(); }
  } catch (error) {
    await diagnostic(error instanceof MongoHookConfigurationError ? 'HOOK_CONFIGURATION_FAILED' : 'MONGO_OPERATION_FAILED', {
      errorName: error instanceof Error ? error.name : 'UNKNOWN_ERROR',
      errorCode: mongoErrorCode(error),
      conflictPath: mongoConflictPath(error),
    });
    process.stderr.write(`AI Dev Assistant interaction capture unavailable: ${error instanceof MongoHookConfigurationError ? error.message : 'MongoDB indisponível.'}\n`);
  } finally {
    await diagnostic('HOOK_TIMINGS', { ...timings, nodeTotalMs: Date.now() - nodeEntryMs });
  }
}

function normalizeHookInput(input: CopilotHookInput): NormalizedHookInput | undefined {
  const eventName = typeof input.hook_event_name === 'string' ? input.hook_event_name : undefined;
  const sessionId = stringValue(input.sessionId) ?? stringValue(input.session_id);
  const cwd = stringValue(input.cwd);
  const timestamp = timestampValue(input.timestamp);
  const prompt = stringValue(input.prompt);
  if (eventName === 'userPromptSubmitted' || eventName === 'UserPromptSubmit' || (eventName === undefined && prompt !== undefined)) {
    return prompt === undefined ? undefined : { hook_event_name: 'UserPromptSubmit', prompt, session_id: sessionId, cwd, timestamp };
  }
  const transcriptPath = stringValue(input.transcriptPath) ?? stringValue(input.transcript_path);
  const isAgentStop = eventName === 'agentStop' || eventName === 'Stop'
    || (eventName === undefined && prompt === undefined && transcriptPath !== undefined);
  if (isAgentStop && sessionId !== undefined) {
    return { hook_event_name: 'Stop', session_id: sessionId, cwd, transcript_path: transcriptPath, timestamp };
  }
  return undefined;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

function timestampValue(value: unknown): string | number | undefined {
  return typeof value === 'string' || typeof value === 'number' ? value : undefined;
}

function mongoErrorCode(error: unknown): string | number | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) return null;
  const code = error.code;
  return typeof code === 'string' || typeof code === 'number' ? code : null;
}

function mongoConflictPath(error: unknown): string | null {
  if (mongoErrorCode(error) !== 40 || !(error instanceof Error)) return null;
  const match = error.message.match(/(?:path|field)\s+['"`]?([A-Za-z0-9_.]+)['"`]?/i);
  return match?.[1] ?? 'UNKNOWN_PATH';
}

function readStdin(): Promise<string> {
  return readUtf8WithinLimit(process.stdin, MAX_STDIN_BYTES);
}

function mongoConfigurationArgument(): string {
  const index = process.argv.indexOf('--mongo-config');
  const argument = index >= 0 ? process.argv[index + 1] : undefined;
  if (argument === undefined || argument.startsWith('--')) {
    throw new MongoHookConfigurationError('O runner exige --mongo-config com um caminho explícito.');
  }
  return argument;
}

// Copilot command hooks must not emit the legacy Local `continue` envelope.
// For notification events, including agentStop, no stdout means "no decision".
void main();
