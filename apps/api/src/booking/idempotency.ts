import { createHash } from 'node:crypto';

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = canonicalizeValue((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

export function hashCanonicalPayload(payload: unknown): string {
  const canonicalJson = JSON.stringify(canonicalizeValue(payload));
  return createHash('sha256').update(canonicalJson).digest('hex');
}
