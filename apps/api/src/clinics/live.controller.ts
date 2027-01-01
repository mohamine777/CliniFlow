import {
  Body,
  Controller,
  Get,
  Post,
  Header,
  Headers,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import type pg from 'pg';
import { z } from 'zod';
import { uuidSchema } from '@cliniflow/contracts';
import { digestToken, generateOpaqueToken } from '@cliniflow/db';
import { SessionGuard, type AuthedRequest } from '../auth/auth.service.js';
import { DbService } from '../db/db.service.js';
import { ApiException } from '../common/api-error.js';
import { parseOrThrow } from '../common/validate.js';

const deny = () => new ApiException(403, 'FORBIDDEN');
const conflict = () => new ApiException(409, 'REVISION_CONFLICT');
const missing = () => new ApiException(404, 'NOT_FOUND');
const id = (v: string) => parseOrThrow(uuidSchema, v);
const actionInput = z
  .object({
    action: z.enum([
      'start',
      'complete',
      'recall',
      'defer',
      'no_show',
      'approve',
      'decline',
      'reinstate',
    ]),
    revision: z.number().int().positive(),
    reason: z.string().trim().min(2).max(200).optional(),
  })
  .strict();
function scope(
  req: AuthedRequest,
  clinic: string,
  permission: 'view' | 'doctor' | 'admin',
) {
  const roles =
    req.auth!.memberships.find((m) => m.clinicId === id(clinic))?.roles ?? [];
  const admin = roles.includes('clinic_admin'),
    doctor = roles.includes('doctor'),
    desk = admin || roles.includes('secretary');
  if (
    !(permission === 'view'
      ? desk || doctor
      : permission === 'admin'
        ? admin
        : doctor)
  )
    throw deny();
  return {
    roleContext: 'staff' as const,
    clinicId: clinic,
    userId: req.auth!.userId,
  };
}
type Context = ReturnType<typeof scope>;
async function log(
  c: pg.PoolClient,
  s: Context,
  object: string,
  action: string,
  reason?: string,
) {
  await c.query(
    `INSERT INTO audit_events(id,actor_user_id,clinic_id,object_type,object_id,action,reason_code)
 VALUES(gen_random_uuid(),$1,$2,'queue',$3,$4,$5)`,
    [s.userId, s.clinicId, object, action, reason],
  );
}
async function lockDoctor(c: pg.PoolClient, s: Context) {
  const row = (
    await c.query<{ id: string; practitioner_id: string; duty: string }>(
      `SELECT f.id,f.practitioner_id,f.duty FROM affiliations f JOIN practitioners p ON p.id=f.practitioner_id WHERE f.clinic_id=$1 AND p.user_id=$2 AND f.published FOR UPDATE OF p,f`,
      [s.clinicId, s.userId],
    )
  ).rows[0];
  if (!row) throw deny();
  return row;
}
const join = ` FROM appointments a JOIN shifts s ON s.id=a.shift_id JOIN affiliations f ON f.id=s.affiliation_id JOIN rooms r ON r.id=s.room_id `;
const eligible = `(CASE WHEN s.mode='numbered_shift' THEN s.starts_at ELSE a.starts_at END <= $2 AND (a.deferred_until IS NULL OR a.deferred_until<=$2))`;
const today = `s.local_date=($2::timestamptz AT TIME ZONE s.time_zone)::date`;
const order = `(a.priority_state='approved') DESC, CASE WHEN s.mode='numbered_shift' THEN a.arrived_at ELSE a.starts_at END,a.arrived_at,a.id`;
async function announce(c: pg.PoolClient, s: Context, visit: string) {
  const call = (
    await c.query(
      `UPDATE appointments a SET status='called',call_seq=nextval('live_call_sequence'),revision=revision+1 FROM shifts sh JOIN rooms r ON sh.room_id=r.id WHERE a.id=$1 AND sh.id=a.shift_id RETURNING a.ticket_number AS number,r.code AS room,a.call_seq::float8 AS sequence,a.status`,
      [visit],
    )
  ).rows[0];
  await c.query(
    `INSERT INTO outbox_events(id,clinic_id,event_type,payload) VALUES(gen_random_uuid(),$1,'queue.called',$2)`,
    [s.clinicId, call],
  );
  return call;
}

@Controller('api/v1/clinics/:clinic')
export class LiveController {
  constructor(private readonly db: DbService) {}
  @Get('display/snapshot')
  @Header('Cache-Control', 'no-store')
  snapshot(
    @Param('clinic') clinic: string,
    @Headers('x-screen-key') key?: string,
  ) {
    if (!key || key.length !== 43) throw deny();
    return this.db.withTx(
      { roleContext: 'staff', clinicId: id(clinic) },
      async (c) => {
        if (
          !(
            await c.query(
              'SELECT 1 FROM screen_keys WHERE clinic_id=$1 AND digest=$2 AND expires_at>now()',
              [clinic, digestToken(key)],
            )
          ).rowCount
        )
          throw deny();
        return (
          await c.query(
            `SELECT a.ticket_number AS number,r.code AS room,a.call_seq::float8 AS sequence,a.status ` +
              join +
              `WHERE a.clinic_id=$1 AND a.status='called' AND ` +
              today +
              ' ORDER BY a.call_seq DESC',
            [clinic, this.db.clock.now()],
          )
        ).rows;
      },
    );
  }
  @Post('display/pair')
  @UseGuards(SessionGuard)
  pair(
    @Param('clinic') clinic: string,
    @Req() req: AuthedRequest,
    @Body() raw: unknown,
  ) {
    const ctx = scope(req, clinic, 'admin'),
      { revoke } = parseOrThrow(
        z.object({ revoke: z.boolean() }).strict(),
        raw,
      );
    return this.db.withTx(ctx, async (c) => {
      await log(c, ctx, clinic, revoke ? 'display.revoked' : 'display.paired');
      if (revoke) {
        await c.query('DELETE FROM screen_keys WHERE clinic_id=$1', [clinic]);
        return { ok: true };
      }
      const token = generateOpaqueToken();
      await c.query(
        `INSERT INTO screen_keys VALUES($1,$2,now()+interval '12 hours') ON CONFLICT(clinic_id) DO UPDATE SET digest=excluded.digest,expires_at=excluded.expires_at`,
        [clinic, digestToken(token)],
      );
      return { code: clinic + '.' + token };
    });
  }
  @Get('queue')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'no-store')
  board(@Param('clinic') clinic: string, @Req() req: AuthedRequest) {
    const ctx = scope(req, clinic, 'view');
    return this.db.withTx(ctx, async (c) => {
      const doctors = (
        await c.query(
          `SELECT f.id,p.display_name AS name,p.user_id=$2 AS mine,f.duty FROM affiliations f JOIN practitioners p ON p.id=f.practitioner_id WHERE f.clinic_id=$1 AND f.published ORDER BY p.display_name`,
          [clinic, ctx.userId],
        )
      ).rows;
      const visits = (
        await c.query(
          `SELECT a.id,a.revision,a.ticket_number AS number,r.code AS room,f.id AS doctor,a.arrived_at AS arrival,a.starts_at AS start,a.priority_state AS priority,a.status,` +
            eligible +
            ` AS eligible,ar.late_minutes AS late ` +
            join +
            ` LEFT JOIN arrivals ar ON ar.appointment_id=a.id WHERE a.clinic_id=$1 AND (a.status IN ('called','consulting') OR (` +
            today +
            ` AND a.status IN ('confirmed','waiting','no_show'))) AND ($3::boolean OR EXISTS(SELECT FROM practitioners p WHERE p.id=f.practitioner_id AND p.user_id=$4)) ORDER BY ` +
            order,
          [
            clinic,
            this.db.clock.now(),
            req
              .auth!.memberships.find((m) => m.clinicId === clinic)!
              .roles.some((v) => v === 'secretary' || v === 'clinic_admin'),
            ctx.userId,
          ],
        )
      ).rows;
      return { doctors, visits };
    });
  }
  @Post('queue/state')
  @UseGuards(SessionGuard)
  state(
    @Param('clinic') clinic: string,
    @Req() req: AuthedRequest,
    @Body() raw: unknown,
  ) {
    const ctx = scope(req, clinic, 'doctor'),
      { state } = parseOrThrow(
        z
          .object({
            state: z.enum([
              'available',
              'break',
              'delayed',
              'off',
              'operating',
            ]),
          })
          .strict(),
        raw,
      );
    return this.db.withTx(ctx, async (c) => {
      const f = await lockDoctor(c, ctx);
      await c.query('UPDATE affiliations SET duty=$1 WHERE id=$2', [
        state,
        f.id,
      ]);
      await log(c, ctx, f.id, 'duty.' + state);
      return { state };
    });
  }
  @Post('queue/next')
  @UseGuards(SessionGuard)
  next(
    @Param('clinic') clinic: string,
    @Req() req: AuthedRequest,
    @Body() raw: unknown,
  ) {
    const ctx = scope(req, clinic, 'doctor');
    const { expected } = parseOrThrow(
      z.object({ expected: uuidSchema }).strict(),
      raw,
    );
    return this.db.withTx(ctx, async (c) => {
      const f = await lockDoctor(c, ctx);
      if (f.duty !== 'available') throw conflict();
      const row = (
        await c.query<{ id: string }>(
          'SELECT a.id ' +
            join +
            `WHERE f.id=$1 AND a.status='waiting' AND ` +
            today +
            ' AND ' +
            eligible +
            ' ORDER BY ' +
            order +
            ' LIMIT 1 FOR UPDATE OF a',
          [f.id, this.db.clock.now()],
        )
      ).rows[0];
      if (!row || row.id !== expected) throw conflict();
      if (
        !(
          await c.query(
            'INSERT INTO live_claims VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
            [f.practitioner_id, clinic, row.id],
          )
        ).rowCount
      )
        throw conflict();
      await log(c, ctx, row.id, 'queue.next');
      return announce(c, ctx, row.id);
    });
  }
  @Post('visits/:visit/actions')
  @UseGuards(SessionGuard)
  action(
    @Param('clinic') clinic: string,
    @Param('visit') visit: string,
    @Req() req: AuthedRequest,
    @Body() raw: unknown,
  ) {
    const ctx = scope(req, clinic, 'doctor'),
      { action, revision, reason } = parseOrThrow(actionInput, raw);
    return this.db.withTx(ctx, async (c) => {
      const f = await lockDoctor(c, ctx),
        now = this.db.clock.now();
      const row = (
        await c.query<{
          status: string;
          priority_state: string;
          arrived_at: Date | null;
          starts_at: Date;
        }>(
          `SELECT a.status,a.priority_state,a.arrived_at,a.starts_at ` +
            join +
            `WHERE a.id=$1 AND (` +
            today +
            ` OR a.status IN ('called','consulting')) AND f.id=$3 AND a.revision=$4 FOR UPDATE OF a`,
          [id(visit), now, f.id, revision],
        )
      ).rows[0];
      if (!row) throw conflict();
      const from: Record<typeof action, string[]> = {
        approve: ['waiting'],
        decline: ['waiting'],
        recall: ['called'],
        start: ['called'],
        defer: ['called'],
        complete: ['consulting'],
        no_show: ['confirmed', 'called'],
        reinstate: ['no_show'],
      };
      if (
        !from[action].includes(row.status) ||
        (['approve', 'decline', 'no_show', 'defer', 'reinstate'].includes(
          action,
        ) &&
          !reason)
      )
        throw conflict();
      await log(c, ctx, visit, 'queue.' + action, reason);
      if (action === 'recall') {
        if (f.duty !== 'available') throw conflict();
        return announce(c, ctx, visit);
      }
      if (action === 'approve' || action === 'decline') {
        if (row.priority_state !== 'requested') throw conflict();
        await c.query(
          'UPDATE appointments SET priority_state=$1,revision=revision+1 WHERE id=$2',
          [action === 'approve' ? 'approved' : 'declined', visit],
        );
        return { ok: true };
      }
      if (action === 'no_show' && row.starts_at > now) throw conflict();
      const status = {
        start: 'consulting',
        defer: 'waiting',
        complete: 'completed',
        no_show: 'no_show',
        reinstate: row.arrived_at ? 'waiting' : 'confirmed',
      }[action];
      await c.query(
        `UPDATE appointments SET status=$1,revision=revision+1,deferred_until=$2 WHERE id=$3`,
        [
          status,
          action === 'defer' ? new Date(now.getTime() + 300000) : null,
          visit,
        ],
      );
      if (status !== 'consulting')
        await c.query('DELETE FROM live_claims WHERE appointment_id=$1', [
          visit,
        ]);
      return { status };
    });
  }
}

@Controller('api/v1/me/queue')
@UseGuards(SessionGuard)
export class PersonalQueueController {
  constructor(private readonly db: DbService) {}
  @Post(':visit/request')
  request(
    @Param('visit') visit: string,
    @Req() req: AuthedRequest,
    @Body() raw: unknown,
  ) {
    parseOrThrow(z.object({}).strict(), raw);
    return this.db.withTx(
      { roleContext: 'patient', userId: req.auth!.userId },
      async (c) => {
        if (
          !(
            await c.query(
              `UPDATE appointments SET priority_state='requested',revision=revision+1 WHERE id=$1 AND status='waiting' AND priority_state='normal'`,
              [id(visit)],
            )
          ).rowCount
        )
          throw missing();
        return { requested: true };
      },
    );
  }
  @Get(':visit')
  @Header('Cache-Control', 'no-store')
  async position(@Param('visit') visit: string, @Req() req: AuthedRequest) {
    const userId = req.auth!.userId;
    const own = await this.db.withTx(
      { roleContext: 'patient', userId },
      async (c) =>
        (
          await c.query<{ clinic_id: string }>(
            'SELECT clinic_id FROM appointments WHERE id=$1',
            [id(visit)],
          )
        ).rows[0],
    );
    if (!own) throw missing();
    return this.db.withTx(
      { roleContext: 'staff', userId, clinicId: own.clinic_id },
      async (c) => {
        const row = (
          await c.query(
            `WITH ranked AS (SELECT a.id,row_number() OVER (ORDER BY ` +
              order +
              `)-1 AS ahead ` +
              join +
              `WHERE f.id=(SELECT sh.affiliation_id FROM appointments x JOIN shifts sh ON sh.id=x.shift_id WHERE x.id=$1) AND a.status='waiting' AND ` +
              today +
              ' AND ' +
              eligible +
              `) SELECT a.status,a.priority_state AS priority,ranked.ahead::int AS ahead FROM appointments a LEFT JOIN ranked ON ranked.id=a.id WHERE a.id=$1 AND EXISTS(SELECT FROM patient_links pl WHERE pl.clinic_id=a.clinic_id AND pl.patient_id=a.patient_id AND pl.user_id=$3 AND pl.revoked_at IS NULL)`,
            [visit, this.db.clock.now(), userId],
          )
        ).rows[0];
        if (!row) throw missing();
        return row;
      },
    );
  }
}
