import { normalizeContact } from '@cliniflow/contracts';
import { channel, issue, consume } from './otp.js';
import { loginBucket, reserveLogin, LOGIN_ACCOUNT_LIMIT, LOGIN_SOURCE_LIMIT } from './login-throttle.js';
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
  normalizeWilaya,
  type ClinicRole,
  type Locale,
  type RegisterPatientInput,
  type UpdateProfileInput,
} from '@cliniflow/contracts';
import {
  digestToken,
  generateOpaqueToken,
  hashPassword,
  verifyPassword,
} from '@cliniflow/db';
import { DbService } from '../db/db.service.js';
import { ApiException, isPgError } from '../common/api-error.js';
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
  preferredWilaya: string | null;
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
  private readonly dummyPasswordHash = hashPassword(generateOpaqueToken());
  constructor(private readonly db: DbService) {}

  async login(
    identifier: string,
    password: string,
    sourceIp: string,
  ): Promise<{ rawToken: string; expiresAt: Date; session: AuthSession }> {
    const env = getEnv();
    // Only the connection-derived address is trusted. The source budget is charged
    // before looking up credentials and remains charged for both successes and failures.
    const sourceAllowed = await this.db.withTx({roleContext:'auth'}, async client => {
      await client.query("DELETE FROM public.login_throttle WHERE window_start < clock_timestamp()-interval '30 minutes'");
      return reserveLogin(client,'source',loginBucket('source',sourceIp),LOGIN_SOURCE_LIMIT);
    });
    if (!sourceAllowed) throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, ERROR_CODES.RATE_LIMITED);
    const result = await this.db.withTx({ roleContext: 'auth' }, async (client) => {
      const userRes = await client.query<{
        id: string;
        verified_identifier: string;
        display_name: string;
        preferred_locale: Locale;
        preferred_wilaya: string | null;
        status: string;
        password_hash: string;
      }>(
        `SELECT u.id, u.verified_identifier, u.display_name, u.preferred_locale,
                u.preferred_wilaya, u.status, c.password_hash
         FROM users u
         JOIN credentials c ON c.user_id = u.id
         WHERE (u.verified_identifier IN ($1, $2) OR COALESCE(u.verified_mobile,u.login_mobile)=$1)
           AND (u.verification_channel IS DISTINCT FROM 'capture' OR $3::boolean)
         ORDER BY (u.verified_identifier = $2) DESC LIMIT 1 FOR UPDATE OF c`,
        [normalizeContact(identifier) ?? identifier, identifier, allowCapture()],
      );

      const user = userRes.rows[0];
      // Known email and phone aliases share a single account budget. Unknown
      // identifiers use the same limit and a dummy scrypt check to avoid a fast path.
      const canonical = normalizeContact(identifier) ?? identifier.trim().toLowerCase();
      const bucket = loginBucket('account', user ? 'user:'+user.id : 'unknown:'+canonical);
      if (!await reserveLogin(client,'account',bucket,LOGIN_ACCOUNT_LIMIT)) return 'limited' as const;
      const passwordValid = verifyPassword(password,user?.password_hash ?? this.dummyPasswordHash);
      if (!user || user.status !== 'active' || !passwordValid) return 'invalid' as const;
      // Successful authentication resets the consecutive attempt budget, but not the source budget.
      await client.query('DELETE FROM public.login_throttle WHERE bucket=$1',[bucket]);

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
        user.preferred_wilaya,
        csrfToken,
      );

      return { rawToken, expiresAt, session };
    });
    // Throw only after COMMIT: rolling back a failed authentication would erase its counter.
    if (result === 'limited') throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, ERROR_CODES.RATE_LIMITED);
    if (result === 'invalid') throw new ApiException(HttpStatus.UNAUTHORIZED, ERROR_CODES.INVALID_CREDENTIALS);
    return result;
  }

  requestCode(
    contact: string,
    purpose: 'register' | 'reset',
    locale: Locale,
    ip: string,
  ) {
    return issue(this.db, contact, purpose, locale, ip);
  }

  async requestEmailVerification(session:AuthSession,locale:Locale,ip:string) {
    const contact=normalizeContact(session.identifier);
    if(!contact?.includes('@'))throw new ApiException(422,'VALIDATION_ERROR');
    return issue(this.db,contact,'verify',locale,ip,session.userId);
  }

  async verifyEmail(session:AuthSession,code:string,password:string) {
    const contact=normalizeContact(session.identifier);
    if(!contact?.includes('@'))throw new ApiException(422,'VALIDATION_ERROR');
    const changed=await this.db.withTx({roleContext:'auth'},async c=>{
      const claim=await consume(c,contact,'verify',code);
      if(!claim||claim.id!==session.userId)return false;
      // Lock credentials first (same order as login); no shared or stale password session survives.
      const credential=await c.query('SELECT user_id FROM credentials WHERE user_id=$1 FOR UPDATE',[session.userId]);
      if(!credential.rowCount)return false;
      const update=await c.query("UPDATE users SET contact_verified_at=clock_timestamp(),verification_channel='live' WHERE id=$1 AND status='active' AND verified_identifier=$2 AND NOT (contact_verified_at IS NOT NULL AND verification_channel IS NOT DISTINCT FROM 'live')",[session.userId,contact]);
      if(!update.rowCount)return false;
      await c.query('UPDATE credentials SET password_hash=$2,updated_at=clock_timestamp() WHERE user_id=$1',[session.userId,hashPassword(password)]);
      await c.query('UPDATE sessions SET revoked_at=clock_timestamp() WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL',[session.userId,session.sessionId]);
      await c.query("INSERT INTO audit_events(id,actor_user_id,object_type,object_id,action) VALUES(gen_random_uuid(),$1,'user',$1::uuid::text,'account.email_verified')",[session.userId]);
      return true;
    });
    if(!changed)throw new ApiException(422,'VALIDATION_ERROR');
    return {verified:true};
  }

  async resetPassword(contact: string, code: string, password: string) {
    const changed = await this.db.withTx(
      { roleContext: 'auth' },
      async (client) => {
        const claim = await consume(client, contact, 'reset', code);
        if (!claim || !claim.id) return false;
        const r = await client.query(
          `UPDATE credentials SET password_hash=$1,updated_at=clock_timestamp()
       WHERE user_id=$2 AND EXISTS(SELECT 1 FROM users WHERE id=$2 AND status='active' AND verified_identifier=$3 AND contact_verified_at IS NOT NULL AND verification_channel=$4)`,
          [
            hashPassword(password),
            claim.id,
            contact,
            channel(contact.includes('@')),
          ],
        );
        if (!r.rowCount) return false;
        await client.query(
          'UPDATE sessions SET revoked_at=clock_timestamp() WHERE user_id=$1 AND revoked_at IS NULL',
          [claim.id],
        );
        await client.query(
          "INSERT INTO audit_events(id,actor_user_id,object_type,object_id,action) VALUES(gen_random_uuid(),$1,'user',$1::uuid::text,'account.password_reset')",
          [claim.id],
        );
        return true;
      },
    );
    if (!changed) throw new ApiException(422, 'VALIDATION_ERROR');
    return { changed: true };
  }

  async registerPatient(
    input: RegisterPatientInput,
  ): Promise<{ rawToken: string; expiresAt: Date; session: AuthSession }> {
    const env = getEnv();
    const canonicalWilaya = input.preferredWilaya
      ? (normalizeWilaya(input.preferredWilaya) ?? null)
      : null;

    try {
      const result = await this.db.withTx(
        { roleContext: 'auth' },
        async (client) => {
          const emailProof = await consume(client, input.contact, 'register', input.code);
          if (!emailProof) return null;
          const userId = crypto.randomUUID();
          await client.query(
            `INSERT INTO users (id, verified_identifier, display_name, preferred_locale, preferred_wilaya, status,contact_verified_at,verification_channel,login_mobile)
           VALUES ($1, $2, $3, $4, $5, 'active',clock_timestamp(),$6,$7)`,
            [
              userId,
              input.contact,
              input.displayName,
              input.preferredLocale,
              canonicalWilaya,
              channel(input.contact.includes('@')),
              input.phone,
            ],
          );
          await client.query(
            `INSERT INTO credentials (user_id, password_hash) VALUES ($1, $2)`,
            [userId, hashPassword(input.password)],
          );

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
            [
              sessionId,
              userId,
              tokenDigest,
              csrfToken,
              expiresAt.toISOString(),
            ],
          );
          await client.query(
            `INSERT INTO audit_events (id, actor_user_id, object_type, object_id, action, metadata)
           VALUES ($1, $2, 'user', $2::uuid::text, 'patient.self_registered', '{}'::jsonb)`,
            [crypto.randomUUID(), userId],
          );

          const session = await this.loadSessionContext(
            client,
            sessionId,
            userId,
            input.contact,
            input.displayName,
            input.preferredLocale,
            canonicalWilaya,
            csrfToken,
          );
          return { rawToken, expiresAt, session };
        },
      );
      if (!result) throw new ApiException(422, 'VALIDATION_ERROR');
      return result;
    } catch (err) {
      if (isPgError(err, '23505')) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          ERROR_CODES.REVISION_CONFLICT,
          'Identifier already registered',
        );
      }
      throw err;
    }
  }

  async updateProfile(
    session: AuthSession,
    input: UpdateProfileInput,
  ): Promise<AuthSession> {
    const nextWilaya =
      input.preferredWilaya === undefined
        ? session.preferredWilaya
        : input.preferredWilaya === null
          ? null
          : (normalizeWilaya(input.preferredWilaya) ?? null);
    const nextName = input.displayName ?? session.displayName;
    const nextLocale = input.preferredLocale ?? session.preferredLocale;

    return this.db.withTx(
      { roleContext: 'auth', userId: session.userId },
      async (client) => {
        await client.query(
          `UPDATE users
           SET display_name = $2, preferred_locale = $3, preferred_wilaya = $4
           WHERE id = $1`,
          [session.userId, nextName, nextLocale, nextWilaya],
        );
        return this.loadSessionContext(
          client,
          session.sessionId,
          session.userId,
          session.identifier,
          nextName,
          nextLocale,
          nextWilaya,
          session.csrfToken,
        );
      },
    );
  }

  async resolveSession(
    rawToken: string | undefined,
  ): Promise<AuthSession | null> {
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
        preferred_wilaya: string | null;
        csrf_token: string;
        expires_at: Date;
        revoked_at: Date | null;
        user_status: string;
      }>(
        `SELECT s.id AS session_id, s.user_id, u.verified_identifier, u.display_name,
                u.preferred_locale, u.preferred_wilaya, s.csrf_token, s.expires_at, s.revoked_at,
                u.status AS user_status
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_digest = $1 AND (u.verification_channel IS DISTINCT FROM 'capture' OR $2::boolean)`,
        [tokenDigest, allowCapture()],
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
        row.preferred_wilaya,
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
    preferredWilaya: string | null,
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
      preferredWilaya,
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

function allowCapture() {
  return process.env.OTP_MODE === 'capture' && process.env.NODE_ENV !== 'production';
}
