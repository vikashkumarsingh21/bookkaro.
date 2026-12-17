import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { loadWebPublicConfig } from './lib/env';

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const config = loadWebPublicConfig();

  const isPreviewAllowed =
    config.enableDemoPreview &&
    (pathname.startsWith('/provider') || pathname.startsWith('/admin'));
  if (isPreviewAllowed) {
    return NextResponse.next({ request });
  }

  if (request.cookies.get('bk_portal_token')?.value) {
    return NextResponse.next({ request });
  }

  const loginUrl = new URL('/login', request.url);
  loginUrl.searchParams.set('next', pathname + search);

  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    return NextResponse.redirect(loginUrl);
  }

  let response = NextResponse.next({ request });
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

  const { data } = await client.auth.getUser();
  if (!data?.user) {
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/provider/:path*',
    '/bookings/:path*',
    '/notifications/:path*',
    '/profile/:path*',
  ],
};
