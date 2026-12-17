import { cookies } from 'next/headers';
import { createSupabaseServerClient } from './supabase/server';

export async function getVerifiedAccessToken() {
  const cookieStore = await cookies();
  const portalToken = cookieStore.get('bk_portal_token')?.value;
  if (portalToken) return portalToken;

  const client = await createSupabaseServerClient();
  if (!client) return null;
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return null;
  return (await client.auth.getSession()).data.session?.access_token ?? null;
}
