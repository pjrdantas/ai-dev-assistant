import { createHash } from 'node:crypto';
import { compareCodeUnits, uniqueCodes } from './catalog.js';

export function stable<T>(values: readonly T[], key: (value: T) => string): T[] {
  return [...values].sort((left, right) => compareCodeUnits(key(left), key(right)));
}

export function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort(compareCodeUnits).map(key => [key, canonicalize(record[key])]));
  }
  return value;
}

export function fingerprint(value: unknown): string {
  const text = JSON.stringify(canonicalize(value));
  return 'dec-sha256-' + createHash('sha256').update(text, 'utf8').digest('hex');
}

export function freezeDeep<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) freezeDeep(child);
  }
  return value;
}

export function canonicalReasonCodes(values: readonly string[]): ReturnType<typeof uniqueCodes> {
  return uniqueCodes(values);
}
