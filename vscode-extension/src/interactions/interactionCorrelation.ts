export type InteractionClassification = 'FULL' | 'PARTIAL' | 'NONE';

export interface InteractionCorrelation {
  readonly interactionId: string;
  readonly workspaceKey: string;
  readonly traceDecisionId: string;
  readonly classification: InteractionClassification;
}

const MARKER = /<!--\s*AI_DEV_ASSISTANT_CORRELATION\s+v=1\s+interactionId=([^\s>]+)\s+workspaceKey=([^\s>]+)\s+traceDecisionId=([^\s>]+)\s+classification=(FULL|PARTIAL|NONE)\s*-->/u;
const TOKEN = /^[A-Za-z0-9._:-]+$/u;

export function formatInteractionCorrelationMarker(value: InteractionCorrelation): string {
  if (!TOKEN.test(value.interactionId) || !TOKEN.test(value.workspaceKey) || !TOKEN.test(value.traceDecisionId)) {
    throw new Error('INVALID_INTERACTION_CORRELATION');
  }
  return `<!-- AI_DEV_ASSISTANT_CORRELATION v=1 interactionId=${value.interactionId} workspaceKey=${value.workspaceKey} traceDecisionId=${value.traceDecisionId} classification=${value.classification} -->`;
}

export function parseInteractionCorrelation(value: string): InteractionCorrelation | undefined {
  const match = MARKER.exec(value);
  if (match === null) return undefined;
  const [, interactionId, workspaceKey, traceDecisionId, classification] = match;
  if (interactionId === undefined || workspaceKey === undefined || traceDecisionId === undefined || classification === undefined) return undefined;
  return Object.freeze({ interactionId, workspaceKey, traceDecisionId, classification: classification as InteractionClassification });
}

export function stripInteractionCorrelationMarker(value: string): string {
  return value.replace(MARKER, '').trim();
}

const REDUCED_RESPONSE = /^\s*(?:<!-- AI_DEV_ASSISTANT_CORRELATION[^\r\n]*-->\s*)?<!-- AI_DEV_ASSISTANT_REUSE_V1 length=(\d{1,5}) -->\r?\n/u;

export function recoveredResponseBase(prompt: string): string | undefined {
  const header = REDUCED_RESPONSE.exec(prompt);
  if (header === null) return undefined;
  return prompt.slice(header[0].length, header[0].length + Number(header[1]));
}
