import { DEFAULT_PLANNING_CITY } from '@bookkaro/contracts';

export interface WebPublicConfig {
  appName: string;
  defaultCity: string;
  apiBaseUrl: string;
  enableDemoFixtures: boolean;
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  supabaseConfigured: boolean;
}

export function loadWebPublicConfig(): WebPublicConfig {
  const isProd = process.env.NODE_ENV === 'production';
  const explicitDemoFlag = process.env.NEXT_PUBLIC_ENABLE_DEMO_FIXTURES;

  // Production mode must never silently publish demonstration fixtures.
  const enableDemoFixtures = isProd ? explicitDemoFlag === 'true' : explicitDemoFlag !== 'false';

  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const rawAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const supabaseUrl = rawUrl && !rawUrl.includes('your-project-ref') ? rawUrl : null;
  const supabaseAnonKey = rawAnon && !rawAnon.includes('replace-with-anon-key') ? rawAnon : null;

  return {
    appName: process.env.NEXT_PUBLIC_APP_NAME ?? 'BOOKKARO',
    defaultCity: process.env.NEXT_PUBLIC_DEFAULT_CITY ?? DEFAULT_PLANNING_CITY,
    apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/v1',
    enableDemoFixtures,
    supabaseUrl,
    supabaseAnonKey,
    supabaseConfigured: Boolean(supabaseUrl && supabaseAnonKey),
  };
}

/**
 * Restricts return URLs to approved internal destinations to prevent open redirects.
 */
export function sanitizeInternalReturnUrl(rawNext: string | null | undefined): string {
  if (!rawNext || typeof rawNext !== 'string') return '/';
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return '/';
  }
  return trimmed;
}
