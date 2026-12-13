import type { ApiErrorEnvelope } from '@bookkaro/contracts';
import { loadWebPublicConfig } from './env';

export async function callDomainApi<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT';
    accessToken?: string;
    idempotencyKey?: string;
    body?: unknown;
  } = {},
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: ApiErrorEnvelope }> {
  const config = loadWebPublicConfig();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const response = await fetch(`${config.apiBaseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });

  const payload = (await response.json().catch(() => null)) as T | ApiErrorEnvelope | null;
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: (payload as ApiErrorEnvelope) ?? {
        code: 'TEMPORARILY_UNAVAILABLE',
        message: 'API request failed.',
        correlationId: 'client-fallback',
      },
    };
  }

  return { ok: true, data: payload as T };
}
