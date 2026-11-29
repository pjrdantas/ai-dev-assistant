import { parseInteractionCorrelation, recoveredResponseBase } from './interactionCorrelation.js';
import { createReadStream } from 'node:fs';
import { readUtf8WithinLimit, InputLimitError } from '../shared/boundedInput.js';
import { containsSensitiveContent } from '../security/sensitiveContent.js';

export const MAX_TRANSCRIPT_BYTES = 4 * 1024 * 1024;
export const MAX_TRANSCRIPT_LINES = 10_000;
export const MAX_JSON_DEPTH = 100;
export const MAX_JSON_NODES = 50_000;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export type TranscriptReadStatus = 'NOT_ATTEMPTED' | 'OK' | 'FAILED';
export type TranscriptStructure = 'JSON' | 'JSONL' | 'EMPTY' | 'UNKNOWN';

export interface FinalResponseProvenance {
  readonly turnId: string;
  readonly interactionId: string;
  readonly messageId: string;
}

export type TranscriptExtraction =
  | { readonly kind: 'FOUND'; readonly response: string; readonly provenance: FinalResponseProvenance; readonly readStatus: 'OK'; readonly structure: TranscriptStructure }
  | { readonly kind: 'UNAVAILABLE'; readonly reason: string; readonly readStatus: TranscriptReadStatus; readonly structure: TranscriptStructure };

/**
 * The VS Code transcript format is not a stable API. This adapter intentionally accepts
 * only explicitly-shaped assistant messages and never fabricates text from unknown data.
 */
export class TranscriptResponseExtractor {
  public async extractFinalAssistantResponse(
    path: string | undefined,
    correlation?: { interactionId: string; workspaceKey: string },
  ): Promise<TranscriptExtraction> {
    if (path === undefined || path.trim() === '') {
      return {
        kind: 'UNAVAILABLE',
        reason: 'TRANSCRIPT_PATH_MISSING',
        readStatus: 'NOT_ATTEMPTED',
        structure: 'UNKNOWN',
      };
    }

    let content: string;

    try {
      const stream = createReadStream(path, {
        highWaterMark: 64 * 1024,
      });
      try {
        content = await readUtf8WithinLimit(stream, MAX_TRANSCRIPT_BYTES);
      } catch (error) {
        stream.destroy();
        throw error;
      }
    } catch (error) {
      if (error instanceof InputLimitError) {
        return {
          kind: 'UNAVAILABLE',
          reason: 'TRANSCRIPT_TOO_LARGE',
          readStatus: 'FAILED',
          structure: 'UNKNOWN',
        };
      }
      return {
        kind: 'UNAVAILABLE',
        reason: fileReason(error),
        readStatus: 'FAILED',
        structure: 'UNKNOWN',
      };
    }

    return this.extractContent(content, correlation);
  }

  public extractContent(content: string, correlation?: { interactionId: string; workspaceKey: string }): TranscriptExtraction {
    if (content.trim() === '') {
      return {
        kind: 'UNAVAILABLE',
        reason: 'TRANSCRIPT_EMPTY',
        readStatus: 'OK',
        structure: 'EMPTY',
      };
    }

    const values = parseValues(content);

    if (values.kind !== 'VALUES') {
      return {
        kind: 'UNAVAILABLE',
        reason: values.reason,
        readStatus: 'OK',
        structure: values.structure,
      };
    }

    const final = selectFinal(values.values, correlation);

    if (final === undefined) {
      return {
        kind: 'UNAVAILABLE',
        reason: 'FINAL_RESPONSE_NOT_FOUND',
        readStatus: 'OK',
        structure: values.structure,
      };
    }

    const { response, provenance } = final;
    if (Buffer.byteLength(response, 'utf8') > MAX_RESPONSE_BYTES) {
      return {
        kind: 'UNAVAILABLE',
        reason: 'FINAL_RESPONSE_TOO_LARGE',
        readStatus: 'OK',
        structure: values.structure,
      };
    }

    if (containsSensitiveContent(response)) {
      return { kind: 'UNAVAILABLE', reason: 'SENSITIVE_RESPONSE', readStatus: 'OK', structure: values.structure };
    }

    return {
      kind: 'FOUND',
      response,
      provenance,
      readStatus: 'OK',
      structure: values.structure,
    };
  }
}

type ParsedValues =
  | { readonly kind: 'VALUES'; readonly values: readonly unknown[]; readonly structure: TranscriptStructure }
  | { readonly kind: 'UNAVAILABLE'; readonly reason: string; readonly structure: TranscriptStructure };

function parseValues(content: string): ParsedValues {
  const wholeDocumentShape = jsonShapeLimit(content);
  if (wholeDocumentShape !== undefined) {
    return { kind: 'UNAVAILABLE', reason: wholeDocumentShape, structure: 'UNKNOWN' };
  }

  try {
    return { kind: 'VALUES', values: [JSON.parse(content)], structure: 'JSON' };
  } catch {
    // JSONL is a common transcript transport, but not an API contract.
  }

  const values: unknown[] = [];
  let lineCount = 0;
  let nodeCount = 0;

  for (const line of content.split(/\r?\n/)) {
    if (line.trim() === '') {
      continue;
    }

    lineCount += 1;
    if (lineCount > MAX_TRANSCRIPT_LINES) {
      return { kind: 'UNAVAILABLE', reason: 'TRANSCRIPT_TOO_MANY_LINES', structure: 'JSONL' };
    }

    const lineShape = jsonShapeLimit(line);
    if (lineShape !== undefined) {
      return { kind: 'UNAVAILABLE', reason: lineShape, structure: 'JSONL' };
    }
    nodeCount += countJsonNodes(line);
    if (nodeCount > MAX_JSON_NODES) {
      return { kind: 'UNAVAILABLE', reason: 'TRANSCRIPT_TOO_MANY_OBJECTS', structure: 'JSONL' };
    }

    try {
      values.push(JSON.parse(line));
    } catch {
      return { kind: 'UNAVAILABLE', reason: 'TRANSCRIPT_UNRECOGNIZED', structure: 'UNKNOWN' };
    }
  }

  return values.length === 0
    ? { kind: 'UNAVAILABLE', reason: 'TRANSCRIPT_UNRECOGNIZED', structure: 'UNKNOWN' }
    : { kind: 'VALUES', values, structure: 'JSONL' };
}

function jsonShapeLimit(content: string): 'TRANSCRIPT_TOO_DEEP' | 'TRANSCRIPT_TOO_MANY_OBJECTS' | undefined {
  let depth = 0;
  let nodeCount = 0;
  let inString = false;
  let escaped = false;

  for (const character of content) {
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }

    if (character === '"') {
      inString = true;
    } else if (character === '{' || character === '[') {
      depth += 1;
      if (depth > MAX_JSON_DEPTH) {
        return 'TRANSCRIPT_TOO_DEEP';
      }
      nodeCount += 1;
      if (nodeCount > MAX_JSON_NODES) {
        return 'TRANSCRIPT_TOO_MANY_OBJECTS';
      }
    } else if (character === '}' || character === ']') {
      depth = Math.max(0, depth - 1);
    }
  }

  return undefined;
}

function countJsonNodes(content: string): number {
  let nodeCount = 0;
  let inString = false;
  let escaped = false;

  for (const character of content) {
    if (inString) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') inString = true;
    else if (character === '{' || character === '[') nodeCount += 1;
  }

  return nodeCount;
}

function selectFinal(values: readonly unknown[], correlation?: { interactionId: string; workspaceKey: string }) {
  if (correlation === undefined) return undefined;
  const records = (values.length === 1 && Array.isArray(values[0]) ? values[0] : values)
    .filter((value): value is { type: string; data: Record<string, unknown> } =>
      value !== null && typeof value === 'object' && 'type' in value && typeof value.type === 'string'
      && 'data' in value && value.data !== null && typeof value.data === 'object');
  const users = records.filter(({ type, data }) => {
    if (type !== 'user.message' || typeof data.content !== 'string') return false;
    const marker = parseInteractionCorrelation(data.content);
    return marker?.interactionId === correlation.interactionId && marker.workspaceKey === correlation.workspaceKey;
  });
  if (users.length !== 1) return undefined;
  const user = users[0]!;
  const { turnId, interactionId } = user.data;
  if ((typeof turnId !== 'string' && typeof turnId !== 'number') || String(turnId).trim() === ''
    || typeof interactionId !== 'string' || interactionId.trim() === '') return undefined;
  const afterUser = records.slice(records.indexOf(user) + 1);
  const nextUser = afterUser.findIndex(({ type }) => type === 'user.message');
  const turn = nextUser === -1 ? afterUser : afterUser.slice(0, nextUser);
  const finals = turn.filter(({ type, data }) => type === 'assistant.message'
    && data.phase === 'final_answer'
    && data.interactionId === interactionId && data.parentToolCallId == null && data.parentAgentTaskId == null);
  if (finals.length !== 1) return undefined;
  const { content, messageId } = finals[0]!.data;
  if (typeof content !== 'string' || content.trim() === '' || typeof messageId !== 'string' || messageId.trim() === '') return undefined;
  const base = recoveredResponseBase(user.data.content as string);
  if (base !== undefined && (base === '' || !content.includes(base) || content.replace(base, '').trim() === '')) return undefined;
  return { response: content.trim(), provenance: { turnId: String(turnId), interactionId, messageId } };
}

function fileReason(error: unknown): string {
  return typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
    ? 'TRANSCRIPT_NOT_FOUND'
    : 'TRANSCRIPT_READ_FAILED';
}
