import { z } from 'zod';

export interface ApiConfig {
  port: number;
  nodeEnv: string;
  appEnv: string;
  corsOrigin: string;
  corsOrigins: string[];
  csrfTrustedOrigins: string[];
  frontendUrl: string | null;
  adminSeedEmail: string | null;
  databaseUrl: string | null;
  databaseConfigured: boolean;
  authConfigured: boolean;
  supabaseUrl: string | null;
  supabaseServiceRoleKey: string | null;
  supabaseJwtIssuer: string | null;
  supabaseJwtAudience: string;
  supabaseJwtSecret: string | null;
  privateEvidenceBucket: string;
  publicMediaBucket: string;
}

const apiEnvSchema = z.object({
  NODE_ENV: z.string().optional(),
  APP_ENV: z.string().optional(),
  PORT: z.string().optional(),
  API_PORT: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_JWT_ISSUER: z.string().optional(),
  SUPABASE_JWT_AUDIENCE: z.string().optional(),
  SUPABASE_JWT_SECRET: z.string().optional(),
  SUPABASE_JWKS_URL: z.string().optional(),
  FRONTEND_URL: z.string().optional(),
  CORS_ORIGIN: z.string().optional(),
  CSRF_TRUSTED_ORIGINS: z.string().optional(),
  ADMIN_SEED_EMAIL: z.string().optional(),
  PRIVATE_EVIDENCE_BUCKET: z.string().optional(),
  PUBLIC_MEDIA_BUCKET: z.string().optional(),
  ENABLE_DEMO_PREVIEW: z.string().optional(),
  NEXT_PUBLIC_ENABLE_DEMO_PREVIEW: z.string().optional(),
  ALLOW_MOCK_AUTH: z.string().optional(),
  ALLOW_LOCAL_SANDBOX: z.string().optional(),
  ALLOW_STAGING_OVERRIDES: z.string().optional(),
});

function nonPlaceholder(val: string | undefined, markers: string[]): string | null {
  if (!val?.trim()) return null;
  for (const m of markers) {
    if (val.includes(m)) return null;
  }
  return val.trim();
}

export function loadApiConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const parsed = apiEnvSchema.parse(env);
  const nodeEnv = parsed.NODE_ENV ?? 'development';
  const appEnv = parsed.APP_ENV ?? (nodeEnv === 'production' ? 'production' : 'local');
  const isProd = nodeEnv === 'production';

  const rawPort = parsed.PORT ?? parsed.API_PORT ?? '4000';
  const port = Number.parseInt(rawPort, 10);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid API_PORT: "${rawPort}". Expected an integer between 1 and 65535.`);
  }

  const databaseUrl = nonPlaceholder(parsed.DATABASE_URL, ['postgres:postgres@localhost']);
  const supabaseUrl = nonPlaceholder(parsed.SUPABASE_URL, ['your-project-ref']);
  const supabaseServiceRoleKey = nonPlaceholder(parsed.SUPABASE_SERVICE_ROLE_KEY, [
    'replace-with-server-only',
  ]);
  const supabaseJwtSecret = nonPlaceholder(parsed.SUPABASE_JWT_SECRET, [
    'replace-with-server-only',
  ]);
  const supabaseJwksUrl = parsed.SUPABASE_JWKS_URL?.trim() || null;

  const frontendUrl = parsed.FRONTEND_URL?.trim() || null;
  const adminSeedEmail = parsed.ADMIN_SEED_EMAIL?.trim() || null;

  const rawCors = frontendUrl ?? parsed.CORS_ORIGIN ?? 'http://localhost:3000';
  const corsOrigins = rawCors
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (isProd) {
    const stagingOverride = parsed.ALLOW_STAGING_OVERRIDES === 'true';
    const hasBypassFlag =
      parsed.ENABLE_DEMO_PREVIEW === 'true' ||
      parsed.NEXT_PUBLIC_ENABLE_DEMO_PREVIEW === 'true' ||
      parsed.ALLOW_MOCK_AUTH === 'true' ||
      parsed.ALLOW_LOCAL_SANDBOX === 'true' ||
      appEnv === 'demo' ||
      appEnv === 'local-sandbox' ||
      appEnv === 'mock';

    if (hasBypassFlag && !stagingOverride) {
      throw new Error(
        'Production boot blocked: demo, local-sandbox, or mock bypass flags are forbidden when NODE_ENV=production.',
      );
    }

    const missing: string[] = [];
    if (!databaseUrl) missing.push('DATABASE_URL');
    if (!supabaseUrl) missing.push('SUPABASE_URL');
    if (!supabaseJwtSecret && !supabaseJwksUrl) missing.push('SUPABASE_JWT_SECRET (or SUPABASE_JWKS_URL)');
    if (!frontendUrl) missing.push('FRONTEND_URL');
    if (!adminSeedEmail) missing.push('ADMIN_SEED_EMAIL');
    if (missing.length > 0) {
      throw new Error(
        `Production boot failed: missing required environment variables: ${missing.join(', ')}`,
      );
    }
    if (corsOrigins.includes('*') || corsOrigins.length === 0) {
      throw new Error(
        'Production boot blocked: FRONTEND_URL / CORS_ORIGIN cannot be empty or wildcard "*".',
      );
    }
  }

  const csrfTrustedOrigins = (parsed.CSRF_TRUSTED_ORIGINS ?? rawCors)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    port,
    nodeEnv,
    appEnv,
    corsOrigin: rawCors,
    corsOrigins,
    csrfTrustedOrigins,
    frontendUrl,
    adminSeedEmail,
    databaseUrl,
    databaseConfigured: Boolean(databaseUrl),
    authConfigured: Boolean(supabaseUrl && (supabaseJwtSecret || supabaseJwksUrl || supabaseUrl)),
    supabaseUrl,
    supabaseServiceRoleKey,
    supabaseJwtIssuer:
      parsed.SUPABASE_JWT_ISSUER ??
      (supabaseUrl ? `${supabaseUrl.replace(/\/$/, '')}/auth/v1` : null),
    supabaseJwtAudience: parsed.SUPABASE_JWT_AUDIENCE ?? 'authenticated',
    supabaseJwtSecret,
    privateEvidenceBucket: parsed.PRIVATE_EVIDENCE_BUCKET ?? 'private-evidence',
    publicMediaBucket: parsed.PUBLIC_MEDIA_BUCKET ?? 'public-media',
  };
}
