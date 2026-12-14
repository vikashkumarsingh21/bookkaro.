import type { ApiErrorEnvelope } from '@bookkaro/contracts';

export async function callDomainApi<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT';
    accessToken?: string;
    idempotencyKey?: string;
    body?: unknown;
  } = {},
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: ApiErrorEnvelope }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  let response: Response;
  try {
    response = await fetch(`/v1${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(35000),
    });
  } catch {
    return {
      ok: false,
      status: 503,
      error: {
        code: 'TEMPORARILY_UNAVAILABLE',
        message: 'Could not reach BOOKKARO. Please retry.',
        correlationId: 'client-network',
      },
    };
  }

  const payload = (await response.json().catch(() => null)) as T | ApiErrorEnvelope | null;
  if (!response.ok || payload === null) {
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
