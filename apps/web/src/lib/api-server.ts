import 'server-only';
import { readDomain } from '@bookkaro/api/http';
import type { ApiErrorEnvelope } from '@bookkaro/contracts';

// Server-rendered pages use the same controllers and guards without a public-network round trip.
export async function callDomainApi<T>(
  path: string,
  options: { accessToken?: string } = {},
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: ApiErrorEnvelope }> {
  try {
    const response = await readDomain(path, options.accessToken);
    const data = JSON.parse(response.payload);
    if (response.statusCode >= 200 && response.statusCode < 300) return { ok: true, data };
    return { ok: false, status: response.statusCode, error: data };
  } catch {
    return {
      ok: false,
      status: 503,
      error: {
        code: 'TEMPORARILY_UNAVAILABLE',
        message: 'BOOKKARO is temporarily unavailable.',
        correlationId: 'server-request',
      },
    };
  }
}
