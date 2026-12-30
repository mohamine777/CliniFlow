import { createHash, timingSafeEqual } from 'node:crypto';
import {
  Injectable,
  HttpStatus,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  ERROR_CODES,
  type ClinicRole,
  type Locale,
} from '@cliniflow/contracts';
import { digestToken, generateOpaqueToken, verifyPassword } from '@cliniflow/db';
import { DbService } from '../db/db.service.js';
import { ApiException } from '../common/api-error.js';
import { getEnv } from '../env.js';

export interface AuthMembership {
  membershipId: string;
  clinicId: string;
  clinicName: string;
  clinicSlug: string;
  roles: ClinicRole[];
}

export interface AuthSession {
  sessionId: string;
  userId: string;
  identifier: string;
  displayName: string;
  preferredLocale: Locale;
  csrfToken: string;
  isOperator: boolean;
  memberships: AuthMembership[];
}

export type AuthedRequest = Request & {
  auth?: AuthSession;
  requestId?: string;
};

@Injectable()
export class AuthService {
  constructor(private readonly db: DbService) {}

  async login(
    identifier: string,
    password: string,
  ): Promise<{ rawToken: string; expiresAt: Date; session: AuthSession }> {
    const env = getEnv();
    return this.db.withTx({ roleContext: 'auth' }, async (client) => {
      const userRes = await client.query<{
        id: string;
        verified_identifier: string;
        display_name: string;
        preferred_locale: Locale;
        status: string;
        password_hash: string;
      }>(
        `SELECT u.id, u.verified_identifier, u.display_name, u.preferred_locale, u.status, c.password_hash
         FROM users u
         JOIN credentials c ON c.user_id = u.id
         WHERE u.verified_identifier = $1`,
        [identifier],
      );

      const user = userRes.rows[0];
      if (
        !user ||
        user.status !== 'active' ||
        !verifyPassword(password, user.password_hash)
      ) {
        throw new ApiException(
          HttpStatus.UNAUTHORIZED,
          ERROR_CODES.INVALID_CREDENTIALS,
          'Invalid identifier or password',
        );
      }

      const rawToken = generateOpaqueToken(32);
      const tokenDigest = digestToken(rawToken);
      const csrfToken = generateOpaqueToken(24);
      const sessionId = crypto.randomUUID();
      const now = this.db.clock.now();
      const expiresAt = new Date(
        now.getTime() + env.SESSION_TTL_HOURS * 60 * 60 * 1000,
      );

      await client.query(
        `INSERT INTO sessions (id, user_id, token_digest, csrf_token, expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [sessionId, user.id, tokenDigest, csrfToken, expiresAt.toISOString()],
      );

      await client.query(
        `INSERT INTO audit_events (id, actor_user_id, object_type, object_id, action, metadata)
         VALUES ($1, $2, 'session', $3, 'session.created', '{}'::jsonb)`,
        [crypto.randomUUID(), user.id, sessionId],
      );

      const session = await this.loadSessionContext(
        client,
        sessionId,
        user.id,
        user.verified_identifier,
        user.display_name,
        user.preferred_locale,
        csrfToken,
      );

      return { rawToken, expiresAt, session };
    });
  }

  async resolveSession(rawToken: string | undefined): Promise<AuthSession | null> {
    if (!rawToken) return null;
    const tokenDigest = digestToken(rawToken);
    const now = this.db.clock.now();

    return this.db.withTx({ roleContext: 'auth' }, async (client) => {
      const res = await client.query<{
        session_id: string;
        user_id: string;
        verified_identifier: string;
        display_name: string;
        preferred_locale: Locale;
        csrf_token: string;
        expires_at: Date;
        revoked_at: Date | null;
        user_status: string;
      }>(
        `SELECT s.id AS session_id, s.user_id, u.verified_identifier, u.display_name,
                u.preferred_locale, s.csrf_token, s.expires_at, s.revoked_at,
                u.status AS user_status
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_digest = $1`,
        [tokenDigest],
      );

      const row = res.rows[0];
      if (!row) return null;
      if (row.revoked_at !== null) return null;
      if (row.user_status !== 'active') return null;
      if (new Date(row.expires_at).getTime() <= now.getTime()) return null;

      return this.loadSessionContext(
        client,
        row.session_id,
        row.user_id,
        row.verified_identifier,
        row.display_name,
        row.preferred_locale,
        row.csrf_token,
      );
    });
  }

  async revokeSession(session: AuthSession): Promise<void> {
    await this.db.withTx(
      { roleContext: 'auth', userId: session.userId },
      async (client) => {
        await client.query(
          `UPDATE sessions SET revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL`,
          [session.sessionId, this.db.clock.now().toISOString()],
        );
        await client.query(
          `INSERT INTO audit_events (id, actor_user_id, object_type, object_id, action, metadata)
           VALUES ($1, $2, 'session', $3, 'session.revoked', '{}'::jsonb)`,
          [crypto.randomUUID(), session.userId, session.sessionId],
        );
      },
    );
  }

  verifyCsrf(session: AuthSession, headerToken: string | undefined): boolean {
    if (!headerToken) return false;
    const a = Buffer.from(session.csrfToken, 'utf8');
    const b = Buffer.from(headerToken, 'utf8');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  digestPayload(payload: unknown): string {
    return createHash('sha256')
      .update(JSON.stringify(payload ?? null))
      .digest('hex');
  }

  private async loadSessionContext(
    client: import('pg').PoolClient,
    sessionId: string,
    userId: string,
    identifier: string,
    displayName: string,
    preferredLocale: Locale,
    csrfToken: string,
  ): Promise<AuthSession> {
    const opRes = await client.query<{ active: boolean }>(
      `SELECT active FROM platform_operators WHERE user_id = $1 AND active = true`,
      [userId],
    );

    const memRes = await client.query<{
      membership_id: string;
      clinic_id: string;
      clinic_name: string;
      clinic_slug: string;
      role: ClinicRole;
    }>(
      `SELECT m.id AS membership_id, m.clinic_id, c.name AS clinic_name,
              c.slug AS clinic_slug, mr.role
       FROM memberships m
       JOIN clinics c ON c.id = m.clinic_id
       JOIN membership_roles mr ON mr.clinic_id = m.clinic_id AND mr.membership_id = m.id
       WHERE m.user_id = $1 AND m.status = 'active'`,
      [userId],
    );

    const map = new Map<string, AuthMembership>();
    for (const row of memRes.rows) {
      const existing = map.get(row.clinic_id);
      if (existing) {
        if (!existing.roles.includes(row.role)) existing.roles.push(row.role);
      } else {
        map.set(row.clinic_id, {
          membershipId: row.membership_id,
          clinicId: row.clinic_id,
          clinicName: row.clinic_name,
          clinicSlug: row.clinic_slug,
          roles: [row.role],
        });
      }
    }

    return {
      sessionId,
      userId,
      identifier,
      displayName,
      preferredLocale,
      csrfToken,
      isOperator: Boolean(opRes.rows[0]?.active),
      memberships: Array.from(map.values()),
    };
  }
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const env = getEnv();
    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    const rawToken = cookies[env.SESSION_COOKIE_NAME];
    const session = await this.auth.resolveSession(rawToken);
    if (!session) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.UNAUTHORIZED,
        'Authentication required',
      );
    }

    const method = req.method.toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      const csrfHeader = req.headers['x-csrf-token'];
      const csrfValue = Array.isArray(csrfHeader) ? csrfHeader[0] : csrfHeader;
      if (!this.auth.verifyCsrf(session, csrfValue)) {
        throw new ApiException(
          HttpStatus.FORBIDDEN,
          ERROR_CODES.CSRF_INVALID,
          'Invalid or missing CSRF token',
        );
      }
    }

    req.auth = session;
    return true;
  }
}
