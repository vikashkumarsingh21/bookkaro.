'use client';

import { createBrowserClient } from '@supabase/ssr';
import { loadWebPublicConfig } from '../env';

export function createSupabaseBrowserClient() {
  const config = loadWebPublicConfig();
  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    return null;
  }
  return createBrowserClient(config.supabaseUrl, config.supabaseAnonKey);
}
