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
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { uuidSchema } from '@cliniflow/contracts';
import { SessionGuard, type AuthedRequest } from '../auth/auth.service.js';
import { DbService } from '../db/db.service.js';
import { ApiException } from '../common/api-error.js';
import { parseOrThrow } from '../common/validate.js';

const cents = z.number().int().min(0).max(2147483647);
const reason = z.string().trim().min(2).max(180);
const issue = z
  .object({
    appointmentId: uuidSchema,
    discount: cents.default(0),
    reason: reason.optional(),
  })
  .strict()
  .refine((x) => Boolean(x.discount) === Boolean(x.reason));
const payment = z
  .object({
    amount: cents.min(1),
    method: z.enum(['cash', 'card', 'transfer']),
    expectedBalance: cents,
  })
  .strict();
const reversal = z.object({ paymentId: uuidSchema, reason }).strict();
const missing = () => new ApiException(404, 'NOT_FOUND');
const conflict = () => new ApiException(409, 'REVISION_CONFLICT');
function context(req: AuthedRequest, clinic: string, manager = false) {
  const clinicId = parseOrThrow(uuidSchema, clinic);
  const roles =
    req.auth!.memberships.find((m) => m.clinicId === clinicId)?.roles ?? [];
  if (
    !roles.includes('clinic_admin') &&
    (manager || !roles.includes('secretary'))
  )
    throw new ApiException(403, 'FORBIDDEN');
  return { roleContext: 'staff' as const, userId: req.auth!.userId, clinicId };
}
type Context = ReturnType<typeof context>;
type Client = pg.PoolClient;
const summary = `SELECT i.id,i.number,i.ticket,i.patient_name AS patient,i.issued_at AS issued,l.fee,l.discount,
 (l.fee-l.discount) AS total,paid.net AS paid,(l.fee-l.discount-paid.net) AS balance
 FROM invoices i JOIN invoice_lines l ON l.invoice_id=i.id
 CROSS JOIN LATERAL (SELECT coalesce(sum(CASE WHEN reversal_of IS NULL THEN amount ELSE -amount END),0)::int AS net FROM payments WHERE invoice_id=i.id) paid `;
async function detail(c: Client, clinic: string, id: string) {
  const row = (
    await c.query(
      `SELECT b.*,i.address,i.clinic_name AS clinic,l.description,l.discount_reason AS reason,
       coalesce((SELECT json_agg(e ORDER BY e.date,e.original NULLS FIRST,e.id) FROM
       (SELECT id,amount,recorded_at AS date,method,reversal_of AS original,reason FROM payments WHERE clinic_id=$1 AND invoice_id=$2) e),'[]') AS entries FROM (` +
        summary +
        `) b JOIN invoices i ON i.id=b.id JOIN invoice_lines l ON l.invoice_id=b.id WHERE i.clinic_id=$1 AND i.id=$2`,
      [clinic, id],
    )
  ).rows[0];
  if (!row) throw missing();
  return row;
}
async function audit(
  c: Client,
  ctx: Context,
  action: string,
  id: string,
  now: Date,
  note?: string,
) {
  await c.query(
    `INSERT INTO audit_events(id,actor_user_id,clinic_id,object_type,object_id,action,occurred_at,reason_code) VALUES(gen_random_uuid(),$1,$2,'billing',$3,$4,$5,$6)`,
    [ctx.userId, ctx.clinicId, id, action, now, note],
  );
}
@Controller('api/v1/clinics/:clinic')
@UseGuards(SessionGuard)
export class BillingController {
  constructor(private readonly db: DbService) {}
  private write(
    ctx: Context,
    key: string | undefined,
    action: string,
    body: unknown,
    fn: (c: Client, now: Date) => Promise<string>,
  ) {
    if (!key || key.length > 128 || !key.trim())
      throw new ApiException(422, 'IDEMPOTENCY_KEY_REQUIRED');
    const route = '/clinics/' + ctx.clinicId + '/billing/' + action;
    const digest = createHash('sha256')
      .update(JSON.stringify(body))
      .digest('hex');
    return this.db.withTx(ctx, async (c) => {
      const values = [ctx.userId, route, key];
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        JSON.stringify(values),
      ]);
      const old = (
        await c.query(
          'SELECT payload_digest,response_body FROM request_keys WHERE actor_user_id=$1 AND route=$2 AND idem_key=$3',
          values,
        )
      ).rows[0];
      if (old) {
        if (old.payload_digest !== digest)
          throw new ApiException(409, 'IDEMPOTENCY_CONFLICT');
        return old.response_body;
      }
      const id = await fn(c, this.db.clock.now());
      const result = await detail(c, ctx.clinicId, id);
      await c.query(
        `INSERT INTO request_keys(id,actor_user_id,route,idem_key,payload_digest,response_status,response_body) VALUES(gen_random_uuid(),$1,$2,$3,$4,201,$5)`,
        [...values, digest, result],
      );
      return result;
    });
  }
  @Get('billing')
  @Header('Cache-Control', 'no-store')
  list(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Query('day') day?: string,
  ) {
    const ctx = context(req, clinic);
    return this.db.withTx(ctx, async (c) => {
      const date = (
        await c.query(
          `SELECT coalesce($1::date,($2::timestamptz AT TIME ZONE time_zone)::date)::text AS day FROM clinics WHERE id=$3`,
          [
            parseOrThrow(z.string().date().optional(), day),
            this.db.clock.now(),
            clinic,
          ],
        )
      ).rows[0].day;
      const visits = (
        await c.query(
          `SELECT a.id,a.ticket_number AS ticket,a.starts_at AS start,p.full_name AS patient,a.fee_centimes_snapshot AS fee FROM appointments a JOIN patients p ON p.id=a.patient_id WHERE a.clinic_id=$1 AND a.status='completed' AND NOT EXISTS(SELECT FROM invoices i WHERE i.appointment_id=a.id) ORDER BY a.starts_at`,
          [clinic],
        )
      ).rows;
      const invoices = (
        await c.query(
          `SELECT b.* FROM (` +
            summary +
            `) b JOIN invoices i ON i.id=b.id JOIN clinics cl ON cl.id=i.clinic_id WHERE i.clinic_id=$1 AND (b.balance>0 OR (b.issued AT TIME ZONE cl.time_zone)::date=$2 OR EXISTS(SELECT FROM payments p WHERE p.invoice_id=b.id AND (p.recorded_at AT TIME ZONE cl.time_zone)::date=$2)) ORDER BY b.issued DESC,b.number DESC`,
          [clinic, date],
        )
      ).rows;
      return { day: date, visits, invoices };
    });
  }
  @Post('invoices')
  create(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Headers('idempotency-key') key: string,
    @Body() raw: unknown,
  ) {
    const x = parseOrThrow(issue, raw),
      ctx = context(req, clinic, x.discount > 0);
    return this.write(ctx, key, 'issue', x, async (c, now) => {
      const a = (
        await c.query(
          `SELECT a.ticket_number,a.fee_centimes_snapshot AS fee,cl.name,cl.address,p.full_name,
 ($3::timestamptz AT TIME ZONE cl.time_zone)::date::text AS day,
 jsonb_build_object('ar',s.name_ar,'fr',s.name_fr,'en',s.name_en) AS description
 FROM appointments a JOIN clinics cl ON cl.id=a.clinic_id JOIN patients p ON p.id=a.patient_id JOIN services s ON s.id=a.service_id
 WHERE a.clinic_id=$1 AND a.id=$2 AND a.status='completed' FOR UPDATE OF a`,
          [clinic, x.appointmentId, now],
        )
      ).rows[0];
      if (!a) throw missing();
      if (x.discount > a.fee) throw new ApiException(422, 'VALIDATION_ERROR');
      if (
        (
          await c.query('SELECT FROM invoices WHERE appointment_id=$1', [
            x.appointmentId,
          ])
        ).rowCount
      )
        throw conflict();
      const num = (
        await c.query(
          `INSERT INTO daily_counters(clinic_id,local_date,prefix,last_value) VALUES($1,$2,'INV',1) ON CONFLICT(clinic_id,local_date,prefix) DO UPDATE SET last_value=daily_counters.last_value+1 RETURNING last_value`,
          [clinic, a.day],
        )
      ).rows[0].last_value;
      const number =
        'INV-' + a.day.replaceAll('-', '') + '-' + String(num).padStart(4, '0');
      const id = (
        await c.query(
          `INSERT INTO invoices(clinic_id,appointment_id,number,issued_at,issuer,clinic_name,address,patient_name,ticket) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
          [
            clinic,
            x.appointmentId,
            number,
            now,
            ctx.userId,
            a.name,
            a.address,
            a.full_name,
            a.ticket_number,
          ],
        )
      ).rows[0].id;
      await c.query(
        'INSERT INTO invoice_lines(clinic_id,invoice_id,description,fee,discount,discount_reason) VALUES($1,$2,$3,$4,$5,$6)',
        [clinic, id, a.description, a.fee, x.discount, x.reason],
      );
      await audit(c, ctx, 'invoice.issued', id, now, x.reason);
      return id;
    });
  }
  @Get('invoices/:invoice')
  @Header('Cache-Control', 'no-store')
  read(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Param('invoice') invoice: string,
  ) {
    return this.db.withTx(context(req, clinic), (c) =>
      detail(c, clinic, parseOrThrow(uuidSchema, invoice)),
    );
  }
  @Post('invoices/:invoice/payments')
  collect(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Param('invoice') invoice: string,
    @Headers('idempotency-key') key: string,
    @Body() raw: unknown,
  ) {
    return this.record(
      context(req, clinic),
      parseOrThrow(uuidSchema, invoice),
      key,
      parseOrThrow(payment, raw),
    );
  }
  @Post('invoices/:invoice/reversals')
  reverse(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Param('invoice') invoice: string,
    @Headers('idempotency-key') key: string,
    @Body() raw: unknown,
  ) {
    return this.record(
      context(req, clinic, true),
      parseOrThrow(uuidSchema, invoice),
      key,
      parseOrThrow(reversal, raw),
    );
  }
  private record(
    ctx: Context,
    id: string,
    key: string,
    x: z.infer<typeof payment> | z.infer<typeof reversal>,
  ) {
    const reversing = 'paymentId' in x;
    return this.write(
      ctx,
      key,
      reversing ? 'reverse' : 'collect',
      { id, ...x },
      async (c, now) => {
        // Serialize all ledger changes for this invoice, including retries by other cashiers.
        if (
          !(
            await c.query(
              'SELECT pg_advisory_xact_lock(hashtextextended(id::text,1)) FROM invoices WHERE id=$1 AND clinic_id=$2',
              [id, ctx.clinicId],
            )
          ).rowCount
        )
          throw missing();
        if ('paymentId' in x) {
          const original = (
            await c.query(
              `SELECT amount,method FROM payments p WHERE p.id=$1 AND p.invoice_id=$2 AND p.reversal_of IS NULL AND NOT EXISTS(SELECT FROM payments r WHERE r.reversal_of=p.id)`,
              [x.paymentId, id],
            )
          ).rows[0];
          if (!original) throw conflict();
          const r = await c.query(
            `INSERT INTO payments(clinic_id,invoice_id,actor,amount,method,recorded_at,reversal_of,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
            [
              ctx.clinicId,
              id,
              ctx.userId,
              original.amount,
              original.method,
              now,
              x.paymentId,
              x.reason,
            ],
          );
          await audit(c, ctx, 'payment.reversed', r.rows[0].id, now, x.reason);
        } else {
          const { balance } = await detail(c, ctx.clinicId, id);
          if (balance !== x.expectedBalance || x.amount > balance)
            throw conflict();
          const r = await c.query(
            `INSERT INTO payments(clinic_id,invoice_id,actor,amount,method,recorded_at) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
            [ctx.clinicId, id, ctx.userId, x.amount, x.method, now],
          );
          await audit(c, ctx, 'payment.received', r.rows[0].id, now);
        }
        return id;
      },
    );
  }
  @Get('reports/daily')
  @Header('Cache-Control', 'no-store')
  report(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Query('day') day: string,
  ) {
    const ctx = context(req, clinic, true);
    return this.db.withTx(ctx, async (c) => {
      const date = parseOrThrow(z.string().date(), day);
      const data = await c.query(
        `WITH bounds AS (
 SELECT $2::date::timestamp AT TIME ZONE time_zone AS lo,($2::date+1)::timestamp AT TIME ZONE time_zone AS hi FROM clinics WHERE id=$1
 ), issued AS (
 SELECT count(*)::int AS count,coalesce(sum(l.fee),0)::float8 AS gross,coalesce(sum(l.discount),0)::float8 AS discounts,
 coalesce(sum(l.fee-l.discount),0)::float8 AS billed FROM invoices i JOIN invoice_lines l ON l.invoice_id=i.id,bounds WHERE i.clinic_id=$1 AND i.issued_at>=lo AND i.issued_at<hi
 ), ledger AS (
 SELECT p.id,p.method,p.amount,p.reversal_of IS NOT NULL AS reversed,p.recorded_at AS date,p.reason,u.display_name AS actor,i.number
 FROM payments p JOIN invoices i ON i.id=p.invoice_id JOIN users u ON u.id=p.actor,bounds WHERE p.clinic_id=$1 AND p.recorded_at>=lo AND p.recorded_at<hi
 ), totals AS (
 SELECT method,sum(CASE WHEN reversed THEN 0 ELSE amount END)::float8 AS received,sum(CASE WHEN reversed THEN amount ELSE 0 END)::float8 AS reversed FROM ledger GROUP BY method
 )
 SELECT issued.*,
 (SELECT name FROM clinics WHERE id=$1) AS clinic,
 (SELECT coalesce(sum(l.fee-l.discount),0)::float8 FROM invoices i JOIN invoice_lines l ON l.invoice_id=i.id,bounds WHERE i.clinic_id=$1 AND i.issued_at<hi)
 - (SELECT coalesce(sum(CASE WHEN reversal_of IS NULL THEN amount ELSE -amount END),0)::float8 FROM payments,bounds WHERE clinic_id=$1 AND recorded_at<hi) AS outstanding,
 coalesce((SELECT sum(received) FROM totals),0) AS received,coalesce((SELECT sum(reversed) FROM totals),0) AS reversed,
 coalesce((SELECT sum(received-reversed) FROM totals),0) AS net,
 coalesce((SELECT json_agg(totals ORDER BY method) FROM totals),'[]') AS methods,
 coalesce((SELECT json_agg(ledger ORDER BY date DESC,id) FROM ledger),'[]') AS entries FROM issued`,
        [clinic, date],
      );
      return { day: date, ...data.rows[0] };
    });
  }
}
