const SYSTEM_REMINDER_OPEN = '<system_reminder>';
const SYSTEM_REMINDER_CLOSE = '</system_reminder>';
const CURRENT_DATETIME_OPEN = '<current_datetime>';
const CURRENT_DATETIME_CLOSE = '</current_datetime>';
const PREFIX_WHITESPACE = /^[\t\r\n ]*/u;
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u;

/**
 * Removes only complete, known Copilot environment blocks at the prompt prefix.
 * The scan is deliberately structural: body tags and malformed blocks remain intact.
 */
export function sanitizePrompt(prompt: string): string {
  let offset = prompt.charCodeAt(0) === 0xFEFF ? 1 : 0;
  let removedBlock = false;

  while (true) {
    offset += leadingWhitespace(prompt.slice(offset)).length;
    const blockEnd = knownPrefixBlockEnd(prompt, offset);
    if (blockEnd === undefined) break;
    offset = blockEnd;
    removedBlock = true;
  }

  return removedBlock ? prompt.slice(offset) : prompt;
}

/** Checks whether a legacy record starts with a complete known environmental block. */
export function hasInjectedEnvironmentPrefix(prompt: string): boolean {
  return sanitizePrompt(prompt) !== prompt;
}

/** Backward-compatible name for callers that only handled the old timestamp prefix. */
export function hasInjectedCurrentDatetimePrefix(prompt: string): boolean {
  return hasInjectedEnvironmentPrefix(prompt);
}

function leadingWhitespace(value: string): string {
  return PREFIX_WHITESPACE.exec(value)?.[0] ?? '';
}

function knownPrefixBlockEnd(prompt: string, offset: number): number | undefined {
  if (prompt.startsWith(SYSTEM_REMINDER_OPEN, offset)) {
    const contentStart = offset + SYSTEM_REMINDER_OPEN.length;
    const close = prompt.indexOf(SYSTEM_REMINDER_CLOSE, contentStart);
    return close < 0 ? undefined : close + SYSTEM_REMINDER_CLOSE.length;
  }

  if (prompt.startsWith(CURRENT_DATETIME_OPEN, offset)) {
    const contentStart = offset + CURRENT_DATETIME_OPEN.length;
    const close = prompt.indexOf(CURRENT_DATETIME_CLOSE, contentStart);
    if (close < 0) return undefined;
    const value = prompt.slice(contentStart, close);
    return ISO_DATETIME.test(value) ? close + CURRENT_DATETIME_CLOSE.length : undefined;
  }

  return undefined;
}
