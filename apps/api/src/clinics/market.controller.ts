import { findWilaya } from '@cliniflow/contracts';
import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { uuidSchema as uuid } from '@cliniflow/contracts';
import { SessionGuard, type AuthedRequest } from '../auth/auth.service.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { DbService } from '../db/db.service.js';
import { ApiException, isPgError } from '../common/api-error.js';
import { parseOrThrow } from '../common/validate.js';

const conflict = () => new ApiException(409, 'REVISION_CONFLICT');
const denied = () => new ApiException(403, 'FORBIDDEN');
const missing = () => new ApiException(404, 'NOT_FOUND');
const label = z.string().trim().min(2).max(150);
const pair = z.object({ slotId: uuid, serviceId: uuid }).strict();
const patient = (req: AuthedRequest) => ({
  roleContext: 'patient' as const,
  userId: req.auth!.userId,
});
async function log(
  c: pg.PoolClient,
  user: string,
  id: string,
  action: string,
  clinic?: string,
) {
  await c.query(
    `INSERT INTO audit_events(id,actor_user_id,object_type,object_id,action,clinic_id) VALUES(gen_random_uuid(),$1,'market',$2,$3,$4)`,
    [user, id, action, clinic],
  );
}
const inventory = ` FROM slots s JOIN shifts h ON h.id=s.shift_id JOIN affiliations f ON f.id=h.affiliation_id
 JOIN clinics cl ON cl.id=s.clinic_id JOIN practitioners p ON p.id=f.practitioner_id JOIN services v ON v.affiliation_id=f.id
 WHERE NOT h.closed AND f.published AND v.published AND cl.publication_status='published' AND s.channel='public' AND NOT s.blocked AND s.starts_at>$1 `;
const projection = `SELECT s.id AS slot,v.id AS service,cl.name AS clinic,coalesce(f.public_name,p.display_name) AS doctor,s.starts_at AS start,v.price_centimes AS fee `;
@Controller('api/v1')
@UseGuards(SessionGuard)
export class MarketController implements OnModuleInit, OnModuleDestroy {
  constructor(
    private readonly db: DbService,
    private readonly bookings: BookingsService,
  ) {}
  private timer?: NodeJS.Timeout;
  private running = false;
  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(async () => {
      if (this.running) return;
      this.running = true;
      try {
        await this.db.pool.query('SELECT wait_tick($1)', [this.db.clock.now()]);
      } catch {
        console.warn('Waitlist refresh unavailable');
      } finally {
        this.running = false;
      }
    }, 15000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  @Get('clinic-requests')
  @Header('Cache-Control', 'no-store')
  applications(@Req() req: AuthedRequest) {
    const { isOperator, userId } = req.auth!;
    return this.db.withTx(
      { roleContext: isOperator ? 'operator' : 'patient', userId },
      async (c) =>
        (
          await c.query(
            `SELECT q.id,q.name,q.commune,q.wilaya,q.address,q.status,q.reason,u.display_name AS applicant FROM clinic_requests q JOIN users u ON u.id=q.applicant ORDER BY (q.status='pending') DESC,q.created_at DESC`,
          )
        ).rows,
    );
  }
  @Post('clinic-requests')
  async register(@Req() req: AuthedRequest, @Body() raw: unknown) {
    const ctx = patient(req);
    if (req.auth!.isOperator) throw denied();
    const x = parseOrThrow(
      z
        .object({
          name: label,
          wilaya: label
            .refine((v) => !!findWilaya(v))
            .transform((v) => findWilaya(v)!.name),
          commune: label,
          address: label,
        })
        .strict(),
      raw,
    );
    try {
      return await this.db.withTx(ctx, async (c) => {
        const row = (
          await c.query(
            'INSERT INTO clinic_requests(applicant,name,wilaya,commune,address) VALUES($1,$2,$3,$4,$5) RETURNING id',
            [ctx.userId, x.name, x.wilaya, x.commune, x.address],
          )
        ).rows[0];
        await log(c, ctx.userId, row.id, 'clinic.requested');
        return row;
      });
    } catch (e) {
      if (isPgError(e, '23505')) throw conflict();
      throw e;
    }
  }
  @Post('clinic-requests/:id/review')
  review(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() raw: unknown,
  ) {
    const { isOperator, userId } = req.auth!;
    if (!isOperator) throw denied();
    const x = parseOrThrow(
      z.object({ approve: z.boolean(), reason: label }).strict(),
      raw,
    );
    return this.db.withTx({ roleContext: 'operator', userId }, async (c) => {
      const q = (
        await c.query(
          "SELECT * FROM clinic_requests WHERE id=$1 AND status='pending' FOR UPDATE",
          [parseOrThrow(uuid, id)],
        )
      ).rows[0];
      if (!q || q.applicant === userId) throw conflict();
      const clinic = x.approve ? randomUUID() : undefined;
      if (clinic) {
        await c.query(
          `INSERT INTO clinics(id,slug,name,publication_status,wilaya,commune,address) VALUES($1,$2,$3,'published',$4,$5,$6)`,
          [clinic, 'clinic-' + clinic, q.name, q.wilaya, q.commune, q.address],
        );
      }
      const status = clinic ? 'approved' : 'rejected';
      await c.query(
        'UPDATE clinic_requests SET status=$1,reviewed_by=$2,reason=$3,clinic_id=$4 WHERE id=$5',
        [status, userId, x.reason, clinic, id],
      );
      if (clinic) {
        const room = randomUUID(),
          mid = randomUUID();
        await c.query(
          "INSERT INTO rooms(id,clinic_id,code,label) VALUES($1,$2,'01','01')",
          [room, clinic],
        );
        await c.query(
          "INSERT INTO resources(id,kind,owner_ref) VALUES(gen_random_uuid(),'room',$1)",
          [room],
        );
        await c.query(
          'INSERT INTO memberships(id,clinic_id,user_id) VALUES($1,$2,$3)',
          [mid, clinic, q.applicant],
        );
        await c.query(
          "INSERT INTO membership_roles(clinic_id,membership_id,role) VALUES($1,$2,'clinic_admin')",
          [clinic, mid],
        );
      }
      await log(c, userId, id, 'clinic.' + status, clinic);
      return { status, clinic };
    });
  }
  @Get('clinics/:clinic/analytics')
  @Header('Cache-Control', 'no-store')
  analytics(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Query('days') days: string,
  ) {
    const ctx = req.auth!;
    if (
      !ctx.memberships.some(
        (m) => m.clinicId === clinic && m.roles.includes('clinic_admin'),
      )
    )
      throw denied();
    const span = parseOrThrow(z.coerce.number().int().min(1).max(90), days);
    return this.db.withTx(
      { roleContext: 'staff', clinicId: clinic, userId: ctx.userId },
      async (c) => {
        const rows = await c.query(
          `WITH days AS (SELECT (($2::timestamptz AT TIME ZONE time_zone)::date-i) AS day FROM clinics CROSS JOIN generate_series(0,$3::int-1) i WHERE id=$1)
 SELECT d.day::text,count(a.id)::int AS booked,count(*) FILTER(WHERE a.status='completed')::int AS completed,
 count(*) FILTER(WHERE a.status='canceled')::int AS cancelled,count(*) FILTER(WHERE a.status='no_show')::int AS absent,
 count(*) FILTER(WHERE a.arrived_at IS NOT NULL)::int AS arrivals FROM days d LEFT JOIN appointments a ON a.clinic_id=$1 AND a.status<>'moved' AND (a.starts_at AT TIME ZONE 'Africa/Algiers')::date=d.day GROUP BY d.day ORDER BY d.day`,
          [clinic, this.db.clock.now(), span],
        );
        return rows.rows;
      },
    );
  }
  @Get('me/bookings/:id/options')
  @Header('Cache-Control', 'no-store')
  options(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.db.withTx(
      patient(req),
      async (c) =>
        (
          await c.query(
            projection +
              inventory +
              ` AND v.id=(SELECT service_id FROM appointments WHERE id=$2 AND status='confirmed' AND starts_at>$1) AND fn_is_slot_bookable(s.id,$1) ORDER BY s.starts_at LIMIT 150`,
            [this.db.clock.now(), parseOrThrow(uuid, id)],
          )
        ).rows,
    );
  }
  @Post('me/bookings/:id/reschedule')
  async move(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Headers('idempotency-key') key: string,
    @Body() raw: unknown,
  ) {
    const { revision, ...x } = parseOrThrow(
      pair.extend({ revision: z.number().int().positive() }),
      raw,
    );
    return (
      await this.bookings.createBooking(req.auth!, x, key, undefined, {
        id: parseOrThrow(uuid, id),
        revision,
      })
    ).body;
  }
  @Get('me/waitlist/slots')
  @Header('Cache-Control', 'no-store')
  full(@Req() req: AuthedRequest, @Query('q') q?: string) {
    return this.db.withTx(
      patient(req),
      async (c) =>
        (
          await c.query(
            projection +
              inventory +
              ` AND (fn_slot_is_occupied(s.clinic_id,s.id) OR wait_blocked(s.id)) AND position(lower($2) in lower(cl.name||' '||coalesce(f.public_name,p.display_name)||' '||cl.wilaya))>0 AND NOT EXISTS(SELECT FROM appointments a WHERE a.shift_id=h.id AND a.status NOT IN ('canceled','moved')) ORDER BY s.starts_at LIMIT 80`,
            [this.db.clock.now(), (q ?? '').slice(0, 100)],
          )
        ).rows,
    );
  }
  @Post('me/waitlist')
  async join(@Req() req: AuthedRequest, @Body() raw: unknown) {
    const x = parseOrThrow(pair, raw),
      ctx = patient(req);
    try {
      return await this.db.withTx(ctx, async (c) => {
        const now = this.db.clock.now();
        await c.query('SELECT advance_wait($1,$2)', [x.slotId, now]);
        if (
          !(
            await c.query(
              'SELECT 1 ' +
                inventory +
                ` AND s.id=$2 AND v.id=$3 AND (fn_slot_is_occupied(s.clinic_id,s.id) OR wait_blocked(s.id)) AND NOT EXISTS(SELECT FROM appointments a WHERE a.shift_id=h.id AND a.status NOT IN ('canceled','moved'))`,
              [now, x.slotId, x.serviceId],
            )
          ).rowCount
        )
          throw conflict();
        return (
          await c.query(
            'INSERT INTO wait_entries(slot_id,user_id,service_id) VALUES($1,$2,$3) RETURNING id',
            [x.slotId, ctx.userId, x.serviceId],
          )
        ).rows[0];
      });
    } catch (e) {
      if (isPgError(e, '23505')) throw conflict();
      throw e;
    }
  }
  @Post('me/waitlist/:id/leave')
  leave(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.db.withTx(patient(req), async (c) => {
      const row = (
        await c.query('SELECT slot_id FROM wait_entries WHERE id=$1', [
          parseOrThrow(uuid, id),
        ])
      ).rows[0];
      if (!row) throw missing();
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,6))', [
        row.slot_id,
      ]);
      if (
        !(
          await c.query(
            "UPDATE wait_entries SET state='left' WHERE id=$1 AND state IN ('offered','waiting')",
            [id],
          )
        ).rowCount
      )
        throw conflict();
      await c.query('SELECT advance_wait($1,$2)', [
        row.slot_id,
        this.db.clock.now(),
      ]);
      return { ok: true };
    });
  }
  @Post('me/waitlist/:id/claim')
  async claim(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Headers('idempotency-key') key: string,
  ) {
    const row = await this.db.withTx(
      patient(req),
      async (c) =>
        (
          await c.query(
            'SELECT slot_id AS "slotId",service_id AS "serviceId" FROM wait_entries WHERE id=$1',
            [parseOrThrow(uuid, id)],
          )
        ).rows[0],
    );
    if (!row) throw missing();
    return (
      await this.bookings.createBooking(
        req.auth!,
        row,
        key,
        undefined,
        undefined,
        id,
      )
    ).body;
  }
  @Get('me/updates')
  @Header('Cache-Control', 'no-store')
  updates(@Req() req: AuthedRequest) {
    const ctx = patient(req),
      now = this.db.clock.now();
    return this.db.withTx(ctx, async (c) => {
      await c.query(
        `SELECT advance_wait(slot_id,$1) FROM wait_entries WHERE state IN ('waiting','offered') ORDER BY slot_id`,
        [now],
      );
      const entries = (
        await c.query(
          `SELECT w.id,w.state,w.until_at AS expiry,s.starts_at AS start,cl.name AS clinic,coalesce(f.public_name,p.display_name) AS doctor,v.price_centimes AS fee FROM wait_entries w JOIN slots s ON s.id=w.slot_id JOIN clinics cl ON cl.id=s.clinic_id JOIN services v ON v.id=w.service_id JOIN affiliations f ON f.id=v.affiliation_id JOIN practitioners p ON p.id=f.practitioner_id WHERE w.state IN ('waiting','offered') ORDER BY s.starts_at`,
        )
      ).rows;
      const enabled = Boolean(
        (
          await c.query(
            'SELECT enabled FROM reminder_preferences WHERE user_id=$1',
            [ctx.userId],
          )
        ).rows[0]?.enabled,
      );
      const reminders = enabled
        ? (
            await c.query(
              `SELECT a.id,a.starts_at AS start,c.name AS clinic FROM appointments a JOIN clinics c ON c.id=a.clinic_id WHERE a.status='confirmed' AND a.starts_at>$1 AND a.starts_at<=$1::timestamptz+interval '24 hours' ORDER BY a.starts_at`,
              [now],
            )
          ).rows
        : [];
      const family = (
        await c.query(
          `SELECT f.id,f.owner_id=$1 AS mine,u.display_name AS name,f.accepted_at IS NOT NULL AS accepted FROM family_shares f JOIN users u ON u.id=CASE WHEN f.owner_id=$1 THEN f.viewer ELSE f.owner_id END WHERE f.revoked_at IS NULL AND (f.accepted_at IS NOT NULL OR f.expires_at>now())`,
          [ctx.userId],
        )
      ).rows;
      const shared = (
        await c.query(
          'SELECT * FROM family_schedule() WHERE starts_at>$1 ORDER BY starts_at',
          [now],
        )
      ).rows;
      return { entries, enabled, reminders, family, shared, now };
    });
  }
  @Post('me/reminders')
  reminders(@Req() req: AuthedRequest, @Body() raw: unknown) {
    const ctx = patient(req),
      x = parseOrThrow(z.object({ enabled: z.boolean() }).strict(), raw);
    return this.db.withTx(ctx, async (c) => {
      await c.query(
        'INSERT INTO reminder_preferences VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled',
        [ctx.userId, x.enabled],
      );
      return x;
    });
  }
  @Post('me/family')
  async invite(@Req() req: AuthedRequest, @Body() raw: unknown) {
    const ctx = patient(req),
      x = parseOrThrow(
        z.object({ identifier: label, consent: z.literal(true) }).strict(),
        raw,
      );
    try {
      return await this.db.withTx(ctx, async (c) => {
        const viewer = (
          await c.query(
            "SELECT id FROM users WHERE verified_identifier=$1 AND status='active' AND id<>$2",
            [x.identifier, ctx.userId],
          )
        ).rows[0];
        if (!viewer) throw missing();
        await c.query(
          'UPDATE family_shares SET revoked_at=now() WHERE owner_id=$1 AND viewer=$2 AND accepted_at IS NULL AND expires_at<=now() AND revoked_at IS NULL',
          [ctx.userId, viewer.id],
        );
        const row = (
          await c.query(
            "INSERT INTO family_shares(owner_id,viewer,expires_at) VALUES($1,$2,now()+interval '24 hours') RETURNING id",
            [ctx.userId, viewer.id],
          )
        ).rows[0];
        await log(c, ctx.userId, row.id, 'family.invited');
        return row;
      });
    } catch (e) {
      if (isPgError(e, '23505')) throw conflict();
      throw e;
    }
  }
  @Post('me/family/:id')
  change(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() raw: unknown,
  ) {
    const ctx = patient(req),
      { accept } = parseOrThrow(
        z.object({ accept: z.boolean() }).strict(),
        raw,
      );
    return this.db.withTx(ctx, async (c) => {
      if (
        !(
          await c.query(
            accept
              ? 'UPDATE family_shares SET accepted_at=now() WHERE id=$1 AND viewer=$2 AND revoked_at IS NULL AND accepted_at IS NULL AND expires_at>now()'
              : 'UPDATE family_shares SET revoked_at=now() WHERE id=$1 AND $2 IN (owner_id,viewer) AND revoked_at IS NULL',
            [parseOrThrow(uuid, id), ctx.userId],
          )
        ).rowCount
      )
        throw missing();
      await log(
        c,
        ctx.userId,
        id,
        accept ? 'family.accepted' : 'family.revoked',
      );
      return { ok: true };
    });
  }
}
