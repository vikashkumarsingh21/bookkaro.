import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { sanitizeInternalReturnUrl } from '../../../lib/env';

export async function GET(request: NextRequest) {
  const next = sanitizeInternalReturnUrl(request.cookies.get('bk_auth_next')?.value ?? null);
  const code = request.nextUrl.searchParams.get('code');
  const client = await createSupabaseServerClient();
  let ok = false;
  if (code && client) {
    try {
      ok = !(await client.auth.exchangeCodeForSession(code)).error;
    } catch {
      ok = false;
    }
  }
  const target = ok ? next : '/login?' + new URLSearchParams({ next, error: 'auth_callback' });
  const response = NextResponse.redirect(new URL(target, request.nextUrl.origin), 303);
  response.cookies.set('bk_auth_next', '', { path: '/auth/callback', maxAge: 0 });
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}
