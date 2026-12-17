const SENSITIVE_KEY_PATTERN = /(password|token|authorization|cookie|otp|aadhaar|pan|phone)/i;

export function redactPii<T>(value: T, depth = 0): T {
  if (depth > 8 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.replace(/\b(\+91[\s-]?)?[6-9]\d{9}\b/g, '[REDACTED_PHONE]') as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactPii(item, depth + 1)) as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactPii(val, depth + 1);
      }
    }
    return out as T;
  }
  return value;
}

export function logStructured(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta: Record<string, unknown> = {},
): void {
  const payload = redactPii({
    timestampUtc: new Date().toISOString(),
    level,
    service: '@bookkaro/api',
    event,
    ...meta,
  });
  const line = JSON.stringify(payload);
  if (level === 'error') {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}
