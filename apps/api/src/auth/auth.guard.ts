import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type {
  AuthenticatedPrincipal,
  PermissionAction,
  PlatformRole,
  ScopedMembership,
} from '@bookkaro/contracts';
import { loadApiConfig } from '../config.js';
import { DatabaseService } from '../db/database.service.js';
import { verifySupabaseAccessToken } from './jwt-verifier.js';
import { evaluateAuthorization, type AuthorizationScope } from './permissions.js';

export interface RequestWithPrincipal {
  headers: Record<string, string | string[] | undefined>;
  correlationId?: string;
  principal?: AuthenticatedPrincipal;
}

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  constructor(private readonly db: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithPrincipal>();
    const authHeader = req.headers.authorization;
    const rawHeader = Array.isArray(authHeader) ? authHeader[0] : authHeader;

    if (!rawHeader || !rawHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Missing bearer access token.',
      });
    }

    const token = rawHeader.slice('Bearer '.length).trim();
    const config = loadApiConfig();

    if (!config.supabaseJwtIssuer) {
      throw new UnauthorizedException({
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Authentication issuer is not configured.',
      });
    }

    let claims;
    try {
      claims = await verifySupabaseAccessToken(token, {
        issuer: config.supabaseJwtIssuer,
        audience: config.supabaseJwtAudience,
        secret: config.supabaseJwtSecret,
        jwksUrl: config.supabaseUrl
          ? `${config.supabaseUrl.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json`
          : null,
      });
    } catch {
      throw new UnauthorizedException({
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Invalid or expired access token.',
      });
    }

    // Standard Supabase JWTs omit phone_confirmed_at. Verify the current Auth record.
    if (claims.phone && !claims.phoneVerified) {
      const confirmed = await this.db.query(
        "SELECT 1 FROM auth.users WHERE id=$1 AND phone_confirmed_at IS NOT NULL AND ltrim(phone, '+')=ltrim($2, '+')",
        [claims.sub, claims.phone],
      );
      claims.phoneVerified = confirmed.rows.length === 1;
    }

    // Load authoritative profile, revocation timestamp, platform roles, and memberships
    const profileRes = await this.db.query<{
      id: string;
      status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
      revoked_before: Date;
      phone_e164: string | null;
    }>(
      `SELECT id, status, revoked_before, phone_e164
       FROM bookkaro.profiles
       WHERE id = $1`,
      [claims.sub],
    );

    let accountStatus: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED' = 'ACTIVE';
    let phoneE164 = claims.phone || null;

    if (profileRes.rows.length === 0) {
      // Auto-provision customer profile row on first valid Supabase Auth request
      await this.db.query(
        `INSERT INTO bookkaro.profiles (id, phone_e164, phone_verified_at, status)
         VALUES ($1, $2, $3, 'ACTIVE')
         ON CONFLICT (id) DO NOTHING`,
        [claims.sub, claims.phone || null, claims.phoneVerified ? new Date().toISOString() : null],
      );
    } else {
      const row = profileRes.rows[0]!;
      accountStatus = row.status;
      phoneE164 = claims.phone || row.phone_e164;
      const revokedBeforeSec = Math.floor(new Date(row.revoked_before).getTime() / 1000);
      if (claims.iat < revokedBeforeSec) {
        throw new UnauthorizedException({
          code: 'AUTHENTICATION_REQUIRED',
          message: 'Session has been revoked. Please sign in again.',
        });
      }
      if (accountStatus !== 'ACTIVE') {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Account is suspended or deactivated.',
        });
      }
      if (claims.phoneVerified && claims.phone && row.phone_e164 !== claims.phone) {
        await this.db.query(
          'UPDATE bookkaro.profiles SET phone_e164=$2,phone_verified_at=now(),updated_at=now() WHERE id=$1',
          [claims.sub, claims.phone],
        );
      }
    }

    const [rolesRes, membershipsRes] = await Promise.all([
      this.db.query<{ role: PlatformRole }>(
        `SELECT role FROM bookkaro.platform_roles WHERE user_id = $1 AND status = 'ACTIVE'`,
        [claims.sub],
      ),
      this.db.query<{
        id: string;
        provider_id: string;
        branch_id: string | null;
        role: ScopedMembership['role'];
        status: 'ACTIVE' | 'REVOKED';
      }>(
        `SELECT id, provider_id, branch_id, role, status
         FROM bookkaro.provider_memberships
         WHERE user_id = $1 AND status = 'ACTIVE'`,
        [claims.sub],
      ),
    ]);

    req.principal = {
      userId: claims.sub,
      phoneE164,
      email: claims.email,
      phoneVerified: claims.phoneVerified,
      aal: claims.aal,
      tokenIssuedAtSec: claims.iat,
      accountStatus,
      platformRoles: rolesRes.rows.map((r) => r.role),
      memberships: membershipsRes.rows.map((m) => ({
        id: m.id,
        providerId: m.provider_id,
        branchId: m.branch_id,
        role: m.role,
        status: m.status,
      })),
    };

    return true;
  }
}

export function authorizeOrThrow(
  principal: AuthenticatedPrincipal | undefined,
  action: PermissionAction,
  scope: AuthorizationScope = {},
): string {
  if (!principal) {
    throw new UnauthorizedException({
      code: 'AUTHENTICATION_REQUIRED',
      message: 'Authentication required.',
    });
  }
  const decision = evaluateAuthorization(principal, action, scope);
  if (!decision.allowed) {
    if (decision.reason === 'MFA_REQUIRED') {
      throw new ForbiddenException({
        code: 'MFA_REQUIRED',
        message: 'Multi-factor authentication (aal2) is required for this privileged action.',
      });
    }
    throw new ForbiddenException({
      code: 'FORBIDDEN',
      message: 'You do not have permission for this operation.',
    });
  }
  return decision.matchedRole;
}
