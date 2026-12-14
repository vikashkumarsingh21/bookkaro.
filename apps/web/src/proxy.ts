import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { loadWebPublicConfig } from './lib/env';

export async function proxy(request: NextRequest) {
  const config = loadWebPublicConfig();
  let response = NextResponse.next({ request });
  if (!config.supabaseUrl || !config.supabaseAnonKey) return response;
  const client = createServerClient(config.supabaseUrl, config.supabaseAnonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(changes, headers) {
        for (const { name, value } of changes) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of changes) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });
  await client.auth.getClaims();
  return response;
}
export const config = {
  matcher: ['/admin/:path*', '/provider/:path*', '/bookings/:path*', '/notifications/:path*'],
};
