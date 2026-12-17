import { DEFAULT_PLANNING_CITY } from '@bookkaro/contracts';

export interface WebPublicConfig {
  appName: string;
  defaultCity: string;
  apiUrl: string | null;
  enableDemoFixtures: boolean;
  enableDemoPreview: boolean;
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  supabaseConfigured: boolean;
}

export function loadWebPublicConfig(): WebPublicConfig {
  const isProd = process.env.NODE_ENV === 'production';
  const explicitDemoFlag = process.env.NEXT_PUBLIC_ENABLE_DEMO_FIXTURES;

  // Production mode must never silently publish demonstration fixtures or preview bypasses.
  const enableDemoFixtures = !isProd && explicitDemoFlag !== 'false';
  const enableDemoPreview = process.env.NEXT_PUBLIC_ENABLE_DEMO_PREVIEW === 'true';

  const rawApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
  const apiUrl =
    rawApiUrl && !(isProd && /localhost|127\.0\.0\.1/.test(rawApiUrl))
      ? rawApiUrl.replace(/\/+$/, '')
      : null;

  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const rawAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const supabaseUrl = rawUrl && !rawUrl.includes('your-project-ref') ? rawUrl : null;
  const supabaseAnonKey = rawAnon && !rawAnon.includes('replace-with-anon-key') ? rawAnon : null;

  return {
    appName: process.env.NEXT_PUBLIC_APP_NAME ?? 'BOOKKARO',
    defaultCity: process.env.NEXT_PUBLIC_DEFAULT_CITY ?? DEFAULT_PLANNING_CITY,
    apiUrl,
    enableDemoFixtures,
    enableDemoPreview,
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
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    Array.from(trimmed).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  ) {
    return '/';
  }
  const url = new URL(trimmed, 'https://bookkaro.invalid');
  if (url.origin !== 'https://bookkaro.invalid' || url.pathname.startsWith('//')) return '/';
  return url.pathname + url.search + url.hash;
}
