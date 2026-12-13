import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';

export interface VerifiedJwtClaims {
  sub: string;
  iat: number;
  exp: number;
  aal: 'aal1' | 'aal2';
  phone: string | null;
  email: string | null;
  phoneVerified: boolean;
}

export interface JwtVerifierOptions {
  issuer: string;
  audience: string;
  secret?: string | null;
  jwksUrl?: string | null;
}

export async function verifySupabaseAccessToken(
  token: string,
  options: JwtVerifierOptions,
): Promise<VerifiedJwtClaims> {
  if (!token || token.split('.').length !== 3) {
    throw new Error('Malformed bearer token');
  }

  let payload: JWTPayload;

  if (options.secret) {
    const key = new TextEncoder().encode(options.secret);
    const verified = await jwtVerify(token, key, {
      issuer: options.issuer,
      audience: options.audience,
    });
    payload = verified.payload;
  } else if (options.jwksUrl) {
    const jwks = createRemoteJWKSet(new URL(options.jwksUrl));
    const verified = await jwtVerify(token, jwks, {
      issuer: options.issuer,
      audience: options.audience,
    });
    payload = verified.payload;
  } else {
    throw new Error('JWT verifier is not configured');
  }

  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Token missing subject');
  }
  if (typeof payload.iat !== 'number' || typeof payload.exp !== 'number') {
    throw new Error('Token missing iat/exp timestamps');
  }

  const rawAal = (payload as Record<string, unknown>).aal;
  const aal: 'aal1' | 'aal2' = rawAal === 'aal2' ? 'aal2' : 'aal1';
  const phone = typeof (payload as Record<string, unknown>).phone === 'string'
    ? ((payload as Record<string, unknown>).phone as string)
    : null;
  const email = typeof (payload as Record<string, unknown>).email === 'string'
    ? ((payload as Record<string, unknown>).email as string)
    : null;
  const userMeta = (payload as Record<string, unknown>).user_metadata as
    | Record<string, unknown>
    | undefined;
  const phoneVerified = Boolean(
    phone && (payload as Record<string, unknown>).phone_confirmed_at !== null &&
      ((payload as Record<string, unknown>).phone_confirmed_at !== undefined ||
        userMeta?.phone_verified === true),
  );

  return {
    sub: payload.sub,
    iat: payload.iat,
    exp: payload.exp,
    aal,
    phone,
    email,
    phoneVerified,
  };
}
