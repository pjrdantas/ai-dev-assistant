export const NLI_PROTOCOL_VERSION = 1 as const;
export type NliWorkerRequest =
  | { readonly version: 1; readonly type: 'initialize'; readonly requestId: string; readonly modelDirectory: string; readonly maxInputTokens: number }
  | { readonly version: 1; readonly type: 'infer'; readonly requestId: string; readonly evidence: string; readonly requirement: string }
  | { readonly version: 1; readonly type: 'dispose'; readonly requestId: string };
export type NliWorkerResponse =
  | { readonly version: 1; readonly type: 'ready'; readonly requestId: string; readonly inputNames: readonly string[]; readonly outputNames: readonly string[] }
  | { readonly version: 1; readonly type: 'result'; readonly requestId: string; readonly label: 'ENTAILMENT' | 'CONTRADICTION' | 'NEUTRAL'; readonly probabilities: readonly number[]; readonly tokenCount: number; readonly tokenizationMs: number; readonly inferenceMs: number }
  | { readonly version: 1; readonly type: 'error'; readonly requestId: string; readonly code: string; readonly message: string }
  | { readonly version: 1; readonly type: 'disposed'; readonly requestId: string; readonly resourcesReleased: true };

export function parseWorkerMessage(line: string, maxBytes: number): NliWorkerResponse {
  if (Buffer.byteLength(line, 'utf8') > maxBytes) throw new Error('MESSAGE_TOO_LARGE');
  let value: unknown;
  try { value = JSON.parse(line); } catch { throw new Error('INVALID_MESSAGE'); }
  if (!value || typeof value !== 'object') throw new Error('INVALID_MESSAGE');
  const message = value as Record<string, unknown>;
  if (message.version !== NLI_PROTOCOL_VERSION || typeof message.type !== 'string' || typeof message.requestId !== 'string' || message.requestId.length === 0) throw new Error('INCOMPATIBLE_MESSAGE');
  if (!['ready', 'result', 'error', 'disposed'].includes(message.type)) throw new Error('INCOMPATIBLE_MESSAGE');
  if (message.type === 'disposed' && message.resourcesReleased !== true) throw new Error('INVALID_DISPOSE_ACK');
  if (message.type === 'result') {
    if (!['ENTAILMENT', 'CONTRADICTION', 'NEUTRAL'].includes(message.label as string) || !Array.isArray(message.probabilities) || !message.probabilities.every((x) => typeof x === 'number' && Number.isFinite(x))) throw new Error('INVALID_OUTPUT');
  }
  if (message.type === 'error' && (typeof message.code !== 'string' || typeof message.message !== 'string')) throw new Error('INVALID_MESSAGE');
  return message as unknown as NliWorkerResponse;
}

export function serializeWorkerRequest(request: NliWorkerRequest, maxBytes: number): string {
  const line = `${JSON.stringify(request)}\n`;
  if (Buffer.byteLength(line, 'utf8') > maxBytes) throw new Error('MESSAGE_TOO_LARGE');
  return line;
}

export function parseWorkerRequest(line: string, maxBytes: number): NliWorkerRequest {
  if (Buffer.byteLength(line, 'utf8') > maxBytes) throw new Error('MESSAGE_TOO_LARGE');
  let value: unknown;
  try { value = JSON.parse(line); } catch { throw new Error('INVALID_MESSAGE'); }
  if (!value || typeof value !== 'object') throw new Error('INVALID_MESSAGE');
  const message = value as Record<string, unknown>;
  if (message.version !== NLI_PROTOCOL_VERSION || typeof message.type !== 'string' || typeof message.requestId !== 'string' || message.requestId.length === 0) throw new Error('INCOMPATIBLE_MESSAGE');
  if (message.type === 'initialize' && typeof message.modelDirectory === 'string' && Number.isSafeInteger(message.maxInputTokens)) return message as unknown as NliWorkerRequest;
  if (message.type === 'infer' && typeof message.evidence === 'string' && typeof message.requirement === 'string') return message as unknown as NliWorkerRequest;
  if (message.type === 'dispose') return message as unknown as NliWorkerRequest;
  throw new Error('INVALID_MESSAGE');
}
