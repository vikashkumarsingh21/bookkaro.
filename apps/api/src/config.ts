export interface ApiConfig {
  port: number;
  appEnv: string;
  corsOrigin: string;
  csrfTrustedOrigins: string[];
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

export function loadApiConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const rawPort = env.PORT ?? env.API_PORT ?? '4000';
  const port = Number.parseInt(rawPort, 10);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid API_PORT: "${rawPort}". Expected an integer between 1 and 65535.`);
  }

  const databaseUrl =
    env.DATABASE_URL && !env.DATABASE_URL.includes('postgres:postgres@localhost')
      ? env.DATABASE_URL
      : null;

  const supabaseUrl =
    env.SUPABASE_URL && !env.SUPABASE_URL.includes('your-project-ref') ? env.SUPABASE_URL : null;

  const supabaseServiceRoleKey =
    env.SUPABASE_SERVICE_ROLE_KEY &&
    !env.SUPABASE_SERVICE_ROLE_KEY.includes('replace-with-server-only')
      ? env.SUPABASE_SERVICE_ROLE_KEY
      : null;

  const supabaseJwtSecret =
    env.SUPABASE_JWT_SECRET && !env.SUPABASE_JWT_SECRET.includes('replace-with-server-only')
      ? env.SUPABASE_JWT_SECRET
      : null;

  const corsOrigin = env.CORS_ORIGIN ?? 'http://localhost:3000';
  const csrfTrustedOrigins = (env.CSRF_TRUSTED_ORIGINS ?? corsOrigin)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    port,
    appEnv: env.APP_ENV ?? 'local',
    corsOrigin,
    csrfTrustedOrigins,
    databaseUrl,
    databaseConfigured: Boolean(databaseUrl),
    authConfigured: Boolean(supabaseUrl && (supabaseJwtSecret || supabaseUrl)),
    supabaseUrl,
    supabaseServiceRoleKey,
    supabaseJwtIssuer:
      env.SUPABASE_JWT_ISSUER ?? (supabaseUrl ? `${supabaseUrl.replace(/\/$/, '')}/auth/v1` : null),
    supabaseJwtAudience: env.SUPABASE_JWT_AUDIENCE ?? 'authenticated',
    supabaseJwtSecret,
    privateEvidenceBucket: env.PRIVATE_EVIDENCE_BUCKET ?? 'private-evidence',
    publicMediaBucket: env.PUBLIC_MEDIA_BUCKET ?? 'public-media',
  };
}
