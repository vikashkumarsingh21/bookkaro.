import { Readable } from 'node:stream';
import { dispatchDomain } from '@bookkaro/api/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function readCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name && rest.length > 0) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

async function domain(request: Request) {
  const { pathname, search } = new URL(request.url);
  const incomingHeaders = Object.fromEntries(request.headers);
  if (!incomingHeaders.authorization) {
    const portalToken = readCookie(incomingHeaders.cookie, 'bk_portal_token');
    if (portalToken) {
      incomingHeaders.authorization = `Bearer ${portalToken}`;
    }
  }
  const result = await dispatchDomain({
    method: request.method,
    url: pathname + search,
    headers: incomingHeaders,
    payload: request.body
      ? Readable.from(request.body as unknown as AsyncIterable<Uint8Array>)
      : undefined,
  });
  const headers = new Headers();
  for (const [key, value] of Object.entries(result.headers)) {
    if (
      value !== undefined &&
      !['content-length', 'transfer-encoding', 'connection', 'keep-alive'].includes(
        key.toLowerCase(),
      )
    )
      for (const item of Array.isArray(value) ? value : [value]) headers.append(key, String(item));
  }
  headers.set('cache-control', 'private, no-store');
  const empty = request.method === 'HEAD' || result.statusCode === 204 || result.statusCode === 304;
  return new Response(empty ? null : new Uint8Array(result.rawPayload), {
    status: result.statusCode,
    headers,
  });
}
export {
  domain as GET,
  domain as POST,
  domain as PUT,
  domain as PATCH,
  domain as DELETE,
  domain as OPTIONS,
  domain as HEAD,
};
