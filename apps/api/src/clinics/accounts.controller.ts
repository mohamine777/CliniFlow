import {
  Controller,
  Body,
  Header,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { uuidSchema } from '@cliniflow/contracts';
import { digestToken, generateOpaqueToken, hashPassword } from '@cliniflow/db';
import { SessionGuard, type AuthedRequest } from '../auth/auth.service.js';
import { DbService } from '../db/db.service.js';
import { ApiException, isPgError } from '../common/api-error.js';
import { parseOrThrow } from '../common/validate.js';
const identifier = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9._-]{3,60}$/);
const name = z.string().trim().min(2).max(100);
const profile = z
  .object({
    name,
    specialty: z.string().min(1).max(80),
    fee: z.number().int().min(0).max(100000000),
  })
  .strict();
const missing = () => new ApiException(404, 'NOT_FOUND');
const conflict = () => new ApiException(409, 'REVISION_CONFLICT');
type Client = pg.PoolClient;
function admin(req: AuthedRequest, clinic: string) {
  const clinicId = parseOrThrow(uuidSchema, clinic);
  if (
    !req.auth!.memberships.some(
      (m) => m.clinicId === clinicId && m.roles.includes('clinic_admin'),
    )
  )
    throw new ApiException(403, 'FORBIDDEN');
  return { roleContext: 'staff' as const, clinicId, userId: req.auth!.userId };
}
type Scope = ReturnType<typeof admin>;
async function record(c: Client, s: Scope, id: string, action: string) {
  await c.query(
    `INSERT INTO audit_events(id,actor_user_id,clinic_id,object_type,object_id,action) VALUES(gen_random_uuid(),$1,$2,'membership',$3,$4)`,
    [s.userId, s.clinicId, id, action],
  );
}
async function setup(c: Client, s: Scope, uid: string, label: string) {
  const code = s.clinicId + '.' + generateOpaqueToken(24);
  await c.query(
    'UPDATE activation_invites SET revoked_at=now() WHERE account_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL',
    [uid],
  );
  await c.query(
    `INSERT INTO activation_invites(id,clinic_id,token_digest,issuer,role,display_name,account_id,expires_at) VALUES(gen_random_uuid(),$1,$2,$3,'doctor',$4,$5,now()+interval '24 hours')`,
    [s.clinicId, digestToken(code), s.userId, label, uid],
  );
  return { code };
}
@Controller('api/v1')
export class SignupController {
  constructor(private readonly db: DbService) {}
  @Post('signup')
  async signup(@Body() body: unknown) {
    const x = parseOrThrow(
      z
        .object({
          name,
          identifier,
          password: z.string().min(12).max(128),
          locale: z.enum(['ar', 'fr', 'en']),
        })
        .strict(),
      body,
    );
    try {
      return await this.db.withTx({ roleContext: 'auth' }, async (c) => {
        const uid = randomUUID();
        await c.query(
          'INSERT INTO users(id,verified_identifier,display_name,preferred_locale) VALUES($1,$2,$3,$4)',
          [uid, x.identifier, x.name, x.locale],
        );
        await c.query(
          'INSERT INTO credentials(user_id,password_hash) VALUES($1,$2)',
          [uid, hashPassword(x.password)],
        );
        await c.query(
          `INSERT INTO audit_events(id,actor_user_id,object_type,object_id,action) VALUES(gen_random_uuid(),$1,'account',$1::uuid::text,'patient.signup')`,
          [uid],
        );
        return { created: true };
      });
    } catch (e) {
      if (isPgError(e, '23505')) throw conflict();
      throw e;
    }
  }
}
@Controller('api/v1/clinics/:clinic/doctors')
@UseGuards(SessionGuard)
export class DoctorsController {
  constructor(private readonly db: DbService) {}
  @Post()
  @Header('Cache-Control', 'no-store')
  async create(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Body() body: unknown,
  ) {
    const s = admin(req, clinic),
      x = parseOrThrow(profile.extend({ identifier }), body);
    try {
      return await this.db.withTx(s, async (c) => {
        if (
          !(
            await c.query('SELECT FROM specialties WHERE code=$1', [
              x.specialty,
            ])
          ).rowCount
        )
          throw missing();
        const uid = randomUUID(),
          mid = randomUUID(),
          pid = randomUUID(),
          aid = randomUUID();
        await c.query(
          "INSERT INTO users(id,verified_identifier,display_name,status) VALUES($1,$2,$3,'pending')",
          [uid, x.identifier, x.name],
        );
        await c.query(
          "INSERT INTO memberships(id,clinic_id,user_id,status) VALUES($1,$2,$3,'pending')",
          [mid, clinic, uid],
        );
        await c.query(
          "INSERT INTO membership_roles(clinic_id,membership_id,role) VALUES($1,$2,'doctor')",
          [clinic, mid],
        );
        await c.query(
          'INSERT INTO practitioners(id,user_id,display_name) VALUES($1,$2,$3)',
          [pid, uid, x.name],
        );
        await c.query(
          "INSERT INTO resources(id,kind,owner_ref) VALUES(gen_random_uuid(),'practitioner',$1)",
          [pid],
        );
        await c.query(
          'INSERT INTO affiliations(id,clinic_id,practitioner_id,specialty_code,published) VALUES($1,$2,$3,$4,false)',
          [aid, clinic, pid, x.specialty],
        );
        await c.query(
          `INSERT INTO services(id,clinic_id,affiliation_id,code,name_ar,name_fr,name_en,duration_min,price_centimes) VALUES(gen_random_uuid(),$1,$2,$3,'استشارة','Consultation','Consultation',30,$4)`,
          [clinic, aid, 'visit-' + aid, x.fee],
        );
        await record(c, s, mid, 'doctor.created');
        return { id: mid, ...(await setup(c, s, uid, x.name)) };
      });
    } catch (e) {
      if (isPgError(e, '23505')) throw conflict();
      throw e;
    }
  }
  @Post(':id')
  @Header('Cache-Control', 'no-store')
  manage(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const s = admin(req, clinic);
    const x = parseOrThrow(
      z.discriminatedUnion('action', [
        profile.extend({ action: z.literal('edit'), serviceId: uuidSchema }),
        z.object({ action: z.literal('remove') }).strict(),
        z.object({ action: z.literal('reissue') }).strict(),
      ]),
      body,
    );
    return this.db.withTx(s, async (c) => {
      const m = (
        await c.query(
          `SELECT m.status,m.user_id,f.id AS affiliation,coalesce(f.public_name,p.display_name) AS name FROM memberships m
 JOIN membership_roles r ON r.membership_id=m.id AND r.role='doctor' JOIN practitioners p ON p.user_id=m.user_id
 JOIN affiliations f ON f.practitioner_id=p.id AND f.clinic_id=m.clinic_id WHERE m.id=$1 AND m.clinic_id=$2 AND m.user_id<>$3 AND m.removed_at IS NULL
 AND NOT EXISTS(SELECT FROM membership_roles mr WHERE mr.membership_id=m.id AND mr.role<>'doctor') FOR UPDATE OF m,f`,
          [parseOrThrow(uuidSchema, id), clinic, s.userId],
        )
      ).rows[0];
      if (!m) throw missing();
      await record(c, s, id, 'doctor.' + x.action);
      if (x.action === 'reissue') {
        if (m.status !== 'pending') throw conflict();
        return setup(c, s, m.user_id, m.name);
      }
      if (x.action === 'edit') {
        if (
          !(
            await c.query('SELECT FROM specialties WHERE code=$1', [
              x.specialty,
            ])
          ).rowCount
        )
          throw missing();
        await c.query(
          'UPDATE affiliations SET public_name=$1,specialty_code=$2 WHERE id=$3',
          [x.name, x.specialty, m.affiliation],
        );
        if (
          !(
            await c.query(
              'UPDATE services SET price_centimes=$1 WHERE id=$2 AND affiliation_id=$3 AND clinic_id=$4',
              [x.fee, x.serviceId, m.affiliation, clinic],
            )
          ).rowCount
        )
          throw missing();
      } else {
        // Keep booked care and operations intact until a human resolves them.
        await c.query(
          'SELECT id FROM shifts WHERE affiliation_id=$1 ORDER BY id FOR UPDATE',
          [m.affiliation],
        );
        if (
          (
            await c.query(
              `SELECT FROM appointments a JOIN shifts h ON h.id=a.shift_id WHERE h.affiliation_id=$1 AND a.status IN ('confirmed','waiting','called','consulting')`,
              [m.affiliation],
            )
          ).rowCount
        )
          throw conflict();
        if (
          (
            await c.query(
              `SELECT FROM reservations b JOIN resources r ON r.id=b.resource_id JOIN practitioners p ON p.id=r.owner_ref WHERE b.clinic_id=$1 AND b.kind='surgery_block' AND b.active AND b.end_at>$2 AND p.user_id=$3`,
              [clinic, this.db.clock.now(), m.user_id],
            )
          ).rowCount
        )
          throw conflict();
        await c.query(
          "UPDATE memberships SET status='suspended',removed_at=now() WHERE id=$1",
          [id],
        );
        await c.query(
          "UPDATE affiliations SET published=false,duty='off' WHERE id=$1",
          [m.affiliation],
        );
        await c.query(
          'UPDATE shifts SET closed=true WHERE affiliation_id=$1 AND ends_at>$2',
          [m.affiliation, this.db.clock.now()],
        );
        await c.query(
          'UPDATE slots SET blocked=true WHERE shift_id IN(SELECT id FROM shifts WHERE affiliation_id=$1 AND closed)',
          [m.affiliation],
        );
        await c.query(
          'UPDATE activation_invites SET revoked_at=now() WHERE clinic_id=$1 AND (account_id=$2 OR issuer=$2) AND consumed_at IS NULL',
          [clinic, m.user_id],
        );
      }
      return { ok: true };
    });
  }
}
