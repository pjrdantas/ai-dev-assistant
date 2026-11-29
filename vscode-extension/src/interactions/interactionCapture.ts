import { createHash, randomUUID } from 'node:crypto';

import type { InteractionRecord, InteractionStatus } from '../infrastructure/mongo/mongoInteractionStore.js';
import { containsSensitiveContent } from '../security/sensitiveContent.js';
import { parseInteractionCorrelation, stripInteractionCorrelationMarker, type InteractionCorrelation } from './interactionCorrelation.js';

export interface UserPromptSubmitInput {
  readonly hook_event_name: 'UserPromptSubmit';
  readonly prompt: string;
  readonly session_id?: string;
  readonly cwd?: string;
  readonly timestamp?: string | number;
}

export type { InteractionCorrelation } from './interactionCorrelation.js';

export function interactionFromUserPrompt(input: UserPromptSubmitInput, now: () => Date = () => new Date()): InteractionRecord {
  const createdAt = input.timestamp === undefined ? now() : new Date(input.timestamp);
  const correlation = parseInteractionCorrelation(input.prompt);
  const originalRequest = stripInteractionCorrelationMarker(input.prompt);
  const sensitive = containsSensitiveContent(originalRequest);
  const cwd = input.cwd;
  const currentWorkspaceKey = workspaceKey(cwd);
  const correlationMatchesWorkspace = correlation === undefined || correlation.workspaceKey === currentWorkspaceKey;
  const status: InteractionStatus = sensitive ? 'SKIPPED_SENSITIVE' : !correlationMatchesWorkspace ? 'RESPONSE_UNAVAILABLE' : 'PENDING';
  return {
    interactionId: correlation?.interactionId ?? randomUUID(),
    sessionId: input.session_id ?? 'unknown-session',
    workspaceKey: currentWorkspaceKey,
    originalRequest: sensitive ? '[REDACTED SENSITIVE PROMPT]' : originalRequest,
    status,
    createdAt: Number.isNaN(createdAt.valueOf()) ? now() : createdAt,
    cwd,
    metadata: {
      source: 'UserPromptSubmit',
      ...(correlation === undefined ? {} : {
        correlationVersion: '1',
        correlationWorkspaceKey: correlation.workspaceKey,
        traceDecisionId: correlation.traceDecisionId,
        decisionClassification: correlation.classification,
        ...(correlationMatchesWorkspace ? {} : { correlationStatus: 'WORKSPACE_MISMATCH' }),
      }),
    },
  };
}

export function workspaceKey(cwd: string | undefined): string | undefined {
  const normalized = normalizeWorkspacePath(cwd);
  return normalized === undefined ? undefined : createHash('sha256').update(normalized).digest('hex');
}

export function normalizeWorkspacePath(cwd: string | undefined): string | undefined {
  if (cwd === undefined || cwd.trim() === '') return undefined;
  const rawPath = cwd.trim().replaceAll('\\', '/').replace(/\/{2,}/g, '/');
  const windowsDrive = /^([A-Za-z]):(?:\/|$)/.exec(rawPath);
  const unc = /^\/\/([^/]+)\/([^/]+)(?:\/|$)/.exec(cwd.trim().replaceAll('\\', '/'));
  if (windowsDrive !== null) {
    return `${windowsDrive[1]!.toLowerCase()}:/${normalizePathSegments(rawPath.slice(windowsDrive[0].length), true).join('/')}`
      .replace(/\/$/, '/')
      .toLowerCase();
  }
  if (unc !== null) {
    const uncRoot = `//${unc[1]}/${unc[2]}`;
    const rest = cwd.trim().replaceAll('\\', '/').slice(unc[0].length);
    const suffix = normalizePathSegments(rest, true).join('/');
    return `${uncRoot}${suffix === '' ? '' : `/${suffix}`}`.toLowerCase();
  }
  const isPosixAbsolute = rawPath.startsWith('/');
  const segments = normalizePathSegments(isPosixAbsolute ? rawPath.slice(1) : rawPath, isPosixAbsolute);
  const normalized = `${isPosixAbsolute ? '/' : ''}${segments.join('/')}`;
  return normalized === '' && isPosixAbsolute ? '/' : normalized;
}

function normalizePathSegments(path: string, absolute: boolean): string[] {
  const segments: string[] = [];
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (segments.length > 0 && segments.at(-1) !== '..') segments.pop();
      else if (!absolute) segments.push('..');
      continue;
    }
    segments.push(segment);
  }
  return segments;
}

export interface WorkspaceOrigin {
  readonly workspaceKey: string;
  readonly normalizedPath: string;
}

export function resolveWorkspaceOrigin(cwd: string | undefined, roots: readonly WorkspaceOrigin[]): WorkspaceOrigin | undefined {
  const normalizedCwd = normalizeWorkspacePath(cwd);
  if (normalizedCwd === undefined) return undefined;
  const matches = roots.filter((root) => isPathWithinWorkspaceOrigin(normalizedCwd, root.normalizedPath));
  if (matches.length === 0) return undefined;
  const longestLength = Math.max(...matches.map((root) => root.normalizedPath.length));
  const mostSpecific = matches.filter((root) => root.normalizedPath.length === longestLength);
  return new Set(mostSpecific.map((root) => root.workspaceKey)).size === 1 ? mostSpecific[0] : undefined;
}

function isPathWithinWorkspaceOrigin(path: string, root: string): boolean {
  return path === root || (root.endsWith('/') ? path.startsWith(root) : path.startsWith(`${root}/`));
}

export function manifestBelongsToWorkspaceOrigin(uriPath: string, originWorkspaceKey: string | undefined, origins: readonly WorkspaceOrigin[]): boolean {
  return originWorkspaceKey !== undefined && resolveWorkspaceOrigin(uriPath, origins)?.workspaceKey === originWorkspaceKey;
}
