import {
  Controller,
  Get,
  Post,
  Header,
  Param,
  Body,
  Req,
  UseGuards,
} from '@nestjs/common';
import type pg from 'pg';
import { z } from 'zod';
import { uuidSchema as uuid } from '@cliniflow/contracts';
import { SessionGuard, type AuthedRequest } from '../auth/auth.service.js';
import { DbService } from '../db/db.service.js';
import { ApiException, isPgError } from '../common/api-error.js';
import { parseOrThrow } from '../common/validate.js';

const text = z.string().trim().min(1).max(5000);
const reason = z.string().trim().min(2).max(300);
const note = z
  .object({
    visit: uuid,
    previous: z.number().int().min(0),
    reason: reason.optional(),
    draft: z.discriminatedUnion('kind', [
      z
        .object({
          kind: z.literal('note'),
          history: text,
          observations: text,
          assessment: text,
          plan: text,
          specialty: text.optional(),
        })
        .strict(),
      z.object({ kind: z.literal('summary'), summary: text }).strict(),
      z
        .object({
          kind: z.literal('prescription'),
          medication: text,
          instructions: text,
          duration: text,
        })
        .strict(),
    ]),
  })
  .strict()
  .refine((x) => !x.previous || !!x.reason);
const surgery = z
  .object({
    visit: uuid,
    plan: text,
    start: z.string().datetime({ offset: true }),
    minutes: z.number().int().min(1).max(1440),
    preparation: z.number().int().min(0).max(480),
    cleanup: z.number().int().min(0).max(480),
    theatre: uuid,
    anesthesia: uuid,
    equipment: uuid,
  })
  .strict();
const deny = () => new ApiException(403, 'FORBIDDEN');
const missing = () => new ApiException(404, 'NOT_FOUND');
const conflict = () => new ApiException(409, 'REVISION_CONFLICT');
function care(req: AuthedRequest, clinic: string) {
  const clinicId = parseOrThrow(uuid, clinic);
  if (
    !req.auth!.memberships.some(
      (m) => m.clinicId === clinicId && m.roles.includes('doctor'),
    )
  )
    throw deny();
  return { roleContext: 'staff' as const, clinicId, userId: req.auth!.userId };
}
type Ctx = ReturnType<typeof care>;
const visits = `SELECT a.id,a.patient_id,a.ticket_number AS ticket,a.status,a.starts_at AS start,p.full_name AS patient,p.local_number AS file,f.specialty_code AS specialty,f.practitioner_id
 FROM appointments a JOIN shifts s ON s.id=a.shift_id JOIN affiliations f ON f.id=s.affiliation_id JOIN patients p ON p.id=a.patient_id
 WHERE a.clinic_id=$1 AND can_chart(a.clinic_id,a.id) `;
async function encounter(
  c: pg.PoolClient,
  ctx: Ctx,
  visit: string,
  lock = true,
) {
  const row = (
    await c.query(visits + ' AND a.id=$2' + (lock ? ' FOR UPDATE OF a' : ''), [
      ctx.clinicId,
      parseOrThrow(uuid, visit),
    ])
  ).rows[0];
  if (!row) throw missing();
  return row;
}
async function audit(
  c: pg.PoolClient,
  user: string,
  clinic: string,
  id: string,
  action: string,
  now: Date,
) {
  await c.query(
    `INSERT INTO audit_events(id,actor_user_id,clinic_id,object_type,object_id,action,occurred_at) VALUES(gen_random_uuid(),$1,$2,'clinical',$3,$4,$5)`,
    [user, clinic, id, action, now],
  );
}
const catalog = `SELECT t.resource_id AS id,t.label,t.role FROM theatre_catalog t JOIN resources r ON r.id=t.resource_id WHERE t.clinic_id=$1 AND r.active AND (t.role<>'surgeon' OR (r.owner_ref=$2 AND r.kind='practitioner')) AND (t.role<>'theatre' OR EXISTS(SELECT FROM rooms WHERE id=r.owner_ref AND clinic_id=$1 AND active)) ORDER BY r.id `;
type Resource = { id: string; label: string; role: string };
@Controller('api/v1/clinics/:clinic')
@UseGuards(SessionGuard)
export class ClinicalController {
  constructor(private readonly db: DbService) {}
  @Get('encounters')
  @Header('Cache-Control', 'no-store')
  list(@Req() req: AuthedRequest, @Param('clinic') clinic: string) {
    const ctx = care(req, clinic);
    return this.db.withTx(ctx, async (c) => {
      await audit(
        c,
        ctx.userId,
        clinic,
        clinic,
        'chart.index',
        this.db.clock.now(),
      );
      return (
        await c.query(
          visits + `ORDER BY (a.status='consulting') DESC,a.starts_at DESC`,
          [clinic],
        )
      ).rows;
    });
  }
  @Get('encounters/:id')
  @Header('Cache-Control', 'no-store')
  chart(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Param('id') id: string,
  ) {
    const ctx = care(req, clinic);
    return this.db.withTx(ctx, async (c) => {
      const v = await encounter(c, ctx, id, false);
      const history = (
        await c.query(
          `SELECT n.id,n.visit_id AS visit,n.version,n.kind,n.created_at AS date,n.template,n.content,n.reason,u.display_name AS author,d.id AS document,d.withdrawn_at AS withdrawn,a.starts_at AS start,a.ticket_number AS ticket
 FROM note_versions n JOIN appointments a ON a.id=n.visit_id JOIN users u ON u.id=n.author LEFT JOIN clinical_documents d ON d.note_id=n.id
 WHERE a.patient_id=$1 AND a.clinic_id=$2 ORDER BY a.starts_at DESC,n.kind,n.version DESC`,
          [v.patient_id, clinic],
        )
      ).rows;
      const resources = (
        await c.query<Resource>(catalog, [clinic, v.practitioner_id])
      ).rows;
      const cases = (
        await c.query(
          `SELECT s.id,s.plan,s.starts_at AS start,s.ends_at AS finish,s.block_start AS reserved,s.block_end AS until,s.cancelled_at AS cancelled,s.cancel_reason AS reason,
 (SELECT json_object_agg(t.role,t.label) FROM reservations b JOIN theatre_catalog t ON t.resource_id=b.resource_id AND t.clinic_id=b.clinic_id WHERE b.surgery_id=s.id) AS team
 FROM surgeries s WHERE s.visit_id=$1 ORDER BY s.starts_at`,
          [id],
        )
      ).rows;
      await audit(c, ctx.userId, clinic, id, 'chart.open', this.db.clock.now());
      return { visit: v, history, resources, cases };
    });
  }
  @Post('encounters')
  @Header('Cache-Control', 'no-store')
  save(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Body() raw: unknown,
  ) {
    const ctx = care(req, clinic),
      x = parseOrThrow(note, raw);
    return this.db.withTx(ctx, async (c) => {
      const v = await encounter(c, ctx, x.visit);
      const prior = (
        await c.query(
          'SELECT coalesce(max(version),0) AS version FROM note_versions WHERE visit_id=$1 AND kind=$2',
          [x.visit, x.draft.kind],
        )
      ).rows[0];
      if (prior.version !== x.previous) throw conflict();
      const now = this.db.clock.now();
      const row = (
        await c.query(
          `INSERT INTO note_versions(clinic_id,visit_id,author,kind,version,template,content,created_at,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,version`,
          [
            clinic,
            x.visit,
            ctx.userId,
            x.draft.kind,
            x.previous + 1,
            v.specialty + '/' + x.draft.kind + '/v1',
            x.draft,
            now,
            x.reason,
          ],
        )
      ).rows[0];
      await audit(
        c,
        ctx.userId,
        clinic,
        row.id,
        x.previous ? 'chart.amended' : 'chart.saved',
        now,
      );
      return row;
    });
  }
  @Post('encounters/:id/release')
  release(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Param('id') visit: string,
    @Body() raw: unknown,
  ) {
    const ctx = care(req, clinic),
      x = parseOrThrow(
        z.object({ versionId: uuid, reviewed: z.literal(true) }).strict(),
        raw,
      );
    return this.db.withTx(ctx, async (c) => {
      await encounter(c, ctx, visit);
      const n = (
        await c.query(
          `SELECT * FROM note_versions n WHERE id=$1 AND visit_id=$2 AND author=$3 AND kind<>'note' AND NOT EXISTS(SELECT FROM note_versions newer WHERE newer.visit_id=n.visit_id AND newer.kind=n.kind AND newer.version>n.version) AND NOT EXISTS(SELECT FROM clinical_documents WHERE note_id=n.id)`,
          [x.versionId, visit, ctx.userId],
        )
      ).rows[0];
      if (!n) throw conflict();
      const now = this.db.clock.now();
      await c.query(
        'UPDATE clinical_documents SET withdrawn_at=$1 WHERE visit_id=$2 AND kind=$3 AND withdrawn_at IS NULL',
        [now, visit, n.kind],
      );
      const doc = (
        await c.query(
          'INSERT INTO clinical_documents(clinic_id,visit_id,note_id,kind,version,content,reviewer,released_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
          [clinic, visit, n.id, n.kind, n.version, n.content, ctx.userId, now],
        )
      ).rows[0];
      await audit(c, ctx.userId, clinic, doc.id, 'document.released', now);
      return doc;
    });
  }
  @Post('encounters/:id/withdraw')
  withdraw(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Param('id') visit: string,
    @Body() raw: unknown,
  ) {
    const ctx = care(req, clinic),
      x = parseOrThrow(z.object({ document: uuid }).strict(), raw);
    return this.db.withTx(ctx, async (c) => {
      await encounter(c, ctx, visit);
      const now = this.db.clock.now();
      if (
        !(
          await c.query(
            'UPDATE clinical_documents SET withdrawn_at=$1 WHERE visit_id=$2 AND id=$3 AND withdrawn_at IS NULL',
            [now, visit, x.document],
          )
        ).rowCount
      )
        throw missing();
      await audit(c, ctx.userId, clinic, x.document, 'document.withdrawn', now);
      return { ok: true };
    });
  }
  @Post('surgeries')
  async schedule(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Body() raw: unknown,
  ) {
    const ctx = care(req, clinic),
      x = parseOrThrow(surgery, raw);
    const start = Date.parse(x.start),
      end = start + x.minutes * 60000,
      lo = new Date(start - x.preparation * 60000),
      hi = new Date(end + x.cleanup * 60000);
    try {
      return await this.db.withTx(ctx, async (c) => {
        const v = await encounter(c, ctx, x.visit);
        const now = this.db.clock.now();
        if (lo <= now) throw new ApiException(422, 'VALIDATION_ERROR');
        const resources = (
          await c.query<Resource>(catalog + ' FOR UPDATE OF r', [
            clinic,
            v.practitioner_id,
          ])
        ).rows;
        const selected = resources.filter(
          (r) =>
            r.role === 'surgeon' ||
            r.id === x[r.role as 'theatre' | 'equipment' | 'anesthesia'],
        );
        if (
          selected.length !== 4 ||
          new Set(selected.map((r) => r.role)).size !== 4
        )
          throw deny();
        const row = (
          await c.query(
            `INSERT INTO surgeries(clinic_id,visit_id,patient_id,author,plan,starts_at,ends_at,block_start,block_end) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
            [
              clinic,
              x.visit,
              v.patient_id,
              ctx.userId,
              x.plan,
              new Date(start),
              new Date(end),
              lo,
              hi,
            ],
          )
        ).rows[0];
        for (const resource of selected)
          await c.query(
            `INSERT INTO reservations(id,resource_id,clinic_id,surgery_id,start_at,end_at,kind) VALUES(gen_random_uuid(),$1,$2,$3,$4,$5,'surgery_block')`,
            [resource.id, clinic, row.id, lo, hi],
          );
        await audit(c, ctx.userId, clinic, row.id, 'surgery.scheduled', now);
        return row;
      });
    } catch (e) {
      if (isPgError(e, '23P01')) throw conflict();
      throw e;
    }
  }
  @Post('surgeries/:id/cancel')
  cancel(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Param('id') id: string,
    @Body() raw: unknown,
  ) {
    const ctx = care(req, clinic),
      x = parseOrThrow(z.object({ reason }).strict(), raw);
    return this.db.withTx(ctx, async (c) => {
      const now = this.db.clock.now();
      if (
        !(
          await c.query(
            'UPDATE surgeries SET cancelled_at=$1,cancel_reason=$2 WHERE id=$3 AND clinic_id=$4 AND cancelled_at IS NULL AND block_start>$1',
            [now, x.reason, parseOrThrow(uuid, id), clinic],
          )
        ).rowCount
      )
        throw conflict();
      await c.query(
        'UPDATE reservations SET active=false WHERE surgery_id=$1 AND clinic_id=$2',
        [id, clinic],
      );
      await audit(c, ctx.userId, clinic, id, 'surgery.cancelled', now);
      return { ok: true };
    });
  }
}
@Controller('api/v1/me/documents')
@UseGuards(SessionGuard)
export class DocumentsController {
  constructor(private readonly db: DbService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  index(@Req() req: AuthedRequest) {
    return this.db.withTx(
      { roleContext: 'patient', userId: req.auth!.userId },
      async (c) =>
        (
          await c.query(
            `SELECT d.id,d.kind,d.version,d.released_at AS date,p.display_name AS author,cl.name AS clinic FROM clinical_documents d JOIN practitioners p ON p.user_id=d.reviewer JOIN clinics cl ON cl.id=d.clinic_id WHERE d.withdrawn_at IS NULL ORDER BY d.released_at DESC`,
          )
        ).rows,
    );
  }
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  read(@Req() req: AuthedRequest, @Param('id') id: string) {
    const user = req.auth!.userId;
    return this.db.withTx(
      { roleContext: 'patient', userId: user },
      async (c) => {
        const row = (
          await c.query(
            `SELECT d.id,d.kind,d.version,d.released_at AS date,d.content,p.display_name AS author,cl.name AS clinic,pt.full_name AS patient,d.clinic_id FROM clinical_documents d JOIN practitioners p ON p.user_id=d.reviewer JOIN clinics cl ON cl.id=d.clinic_id JOIN appointments a ON a.id=d.visit_id JOIN patients pt ON pt.id=a.patient_id WHERE d.id=$1 AND d.withdrawn_at IS NULL`,
            [parseOrThrow(uuid, id)],
          )
        ).rows[0];
        if (!row) throw missing();
        await audit(
          c,
          user,
          row.clinic_id,
          id,
          'document.open',
          this.db.clock.now(),
        );
        return row;
      },
    );
  }
}
