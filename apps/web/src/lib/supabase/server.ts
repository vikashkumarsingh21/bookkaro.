import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { loadWebPublicConfig } from '../env';

/**
 * Request-specific Supabase server client.
 * Always call `supabase.auth.getUser()` rather than trusting unverified `getSession()`.
 */
export async function createSupabaseServerClient() {
  const config = loadWebPublicConfig();
  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    return null;
  }

  const cookieStore = await cookies();
  return createServerClient(config.supabaseUrl, config.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Component read-only cookie store; middleware/route handlers handle refresh.
        }
      },
    },
  });
}
