import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import {
  createClinicPatientSchema,
  uuidSchema as id,
} from '@cliniflow/contracts';
import { digestToken, generateOpaqueToken, hashPassword, verifyPassword } from '@cliniflow/db';
import { SessionGuard, type AuthedRequest } from '../auth/auth.service.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { DbService } from '../db/db.service.js';
import { ApiException, isPgError } from '../common/api-error.js';
import { parseOrThrow } from '../common/validate.js';

const denied = () => new ApiException(403, 'FORBIDDEN');
const missing = () => new ApiException(404, 'NOT_FOUND');
const conflict = () => new ApiException(409, 'REVISION_CONFLICT');
const staffInvite = z.discriminatedUnion('role', [
  z
    .object({
      role: z.literal('secretary'),
      name: z.string().trim().min(2).max(100),
    })
    .strict(),
  z
    .object({
      role: z.literal('doctor'),
      name: z.string().trim().min(2).max(100),
      specialty: z.string().min(1).max(80),
      fee: z.number().int().min(0).max(100000000),
    })
    .strict(),
  z
    .object({
      role: z.literal('patient'),
      patientId: id,
      verified: z.literal(true),
    })
    .strict(),
]);
async function provisionDoctor(
  c: pg.PoolClient, clinic: string, uid: string,
  doctor: { name: string; specialty: string; fee: number },
) {
  const pid = randomUUID(),
    aff = randomUUID();
  await c.query(
    'INSERT INTO practitioners(id,user_id,display_name) VALUES($1,$2,$3)',
    [pid, uid, doctor.name],
  );
  await c.query(
    "INSERT INTO resources(id,kind,owner_ref) VALUES(gen_random_uuid(),'practitioner',$1)",
    [pid],
  );
  await c.query(
    'INSERT INTO affiliations(id,clinic_id,practitioner_id,specialty_code,published) VALUES($1,$2,$3,$4,true)',
    [aff, clinic, pid, doctor.specialty],
  );
  await c.query(
    `INSERT INTO services(id,clinic_id,affiliation_id,code,name_ar,name_fr,name_en,duration_min,price_centimes) VALUES(gen_random_uuid(),$1,$2,$3,'استشارة','Consultation','Consultation',30,$4)`,
    [clinic, aff, 'visit-' + aff, doctor.fee],
  );
}

async function audit(
  c: pg.PoolClient,
  actor: string,
  clinic: string,
  objectId: string,
  action: string,
) {
  await c.query(
    `INSERT INTO audit_events(id,actor_user_id,clinic_id,object_type,object_id,action,metadata) VALUES(gen_random_uuid(),$1,$2,$3,$4,$5,'{}')`,
    [actor, clinic, action.split('.')[0], objectId, action],
  );
}
function access(
  req: AuthedRequest,
  clinic: string,
  permission: 'desk' | 'admin' | 'schedule' | 'staff',
) {
  parseOrThrow(id, clinic);
  const roles =
    req.auth!.memberships.find((m) => m.clinicId === clinic)?.roles ?? [];
  const admin = roles.includes('clinic_admin');
  const desk = admin || roles.includes('secretary');
  const schedule = admin || roles.includes('doctor');
  if (!{ desk, admin, schedule, staff: desk || schedule }[permission])
    throw denied();
  return { admin, desk, schedule, user: req.auth!.userId };
}
@Controller('api/v1')
export class ActivationController {
  constructor(private readonly db: DbService) {}
  @Post('activations')
  async activate(@Body() raw: unknown) {
    const input = parseOrThrow(
      z
        .object({
          code: z.string().trim().max(120),
          identifier: z
            .string()
            .trim()
            .regex(/^[a-zA-Z0-9._-]{3,60}$/),
          password: z.string().min(12).max(128),
        })
        .strict(),
      raw,
    );
    const clinic = parseOrThrow(id, input.code.split('.')[0]);
    try {
      return await this.db.withTx(
        { roleContext: 'staff', clinicId: clinic },
        async (c) => {
          const inv = (
            await c.query<{
              id: string;
              display_name: string;
              issuer: string;
              role: string;
              patient_id: string;
              specialty: string;
              fee: number;
            }>(
              `UPDATE activation_invites SET consumed_at=now() WHERE clinic_id=$1 AND token_digest=$2 AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>now() AND EXISTS (SELECT FROM memberships m WHERE m.clinic_id=$1 AND m.user_id=issuer AND m.status='active') RETURNING *`,
              [clinic, digestToken(input.code)],
            )
          ).rows[0];
          if (!inv) throw missing();
          const uid = randomUUID();
          await c.query(
            'INSERT INTO users(id,verified_identifier,display_name) VALUES($1,$2,$3)',
            [uid, input.identifier, inv.display_name],
          );
          await c.query(
            'INSERT INTO credentials(user_id,password_hash) VALUES($1,$2)',
            [uid, hashPassword(input.password)],
          );
          if (inv.role === 'patient') {
            await c.query(
              'INSERT INTO patient_links(id,clinic_id,patient_id,user_id,verified_by) VALUES(gen_random_uuid(),$1,$2,$3,$4)',
              [clinic, inv.patient_id, uid, inv.issuer],
            );
          } else {
            const mid = randomUUID();
            await c.query(
              'INSERT INTO memberships(id,clinic_id,user_id) VALUES($1,$2,$3)',
              [mid, clinic, uid],
            );
            await c.query(
              'INSERT INTO membership_roles(clinic_id,membership_id,role) VALUES($1,$2,$3)',
              [clinic, mid, inv.role],
            );
            if (inv.role === 'doctor') {
              await provisionDoctor(c, clinic, uid, {
                name: inv.display_name, specialty: inv.specialty, fee: inv.fee,
              });
            }
          }
          await audit(c, uid, clinic, inv.id, 'invitation.activated');
          return { activated: true };
        },
      );
    } catch (e) {
      if (isPgError(e, '23505')) throw conflict();
      throw e;
    }
  }
}

@Controller('api/v1/clinics/:clinic')
@UseGuards(SessionGuard)
export class OperationsController {
  constructor(
    private readonly db: DbService,
    private readonly bookings: BookingsService,
  ) {}
  @Get('operations')
  @Header('Cache-Control', 'no-store')
  load(@Req() req: AuthedRequest, @Param('clinic') clinic: string) {
    const { user, admin, desk, schedule } = access(req, clinic, 'staff');
    return this.db.withTx(
      { roleContext: 'staff', userId: user, clinicId: clinic },
      async (c) => {
        const now = this.db.clock.now();
        const members = admin
          ? (
              await c.query(
                `SELECT m.id,u.display_name AS name,m.status,r.role,
                  CASE WHEN strpos(u.verified_identifier,'@')>0 THEN u.verified_identifier END AS email, f.specialty_code AS specialty, (SELECT min(v.price_centimes) FROM services v WHERE v.affiliation_id=f.id AND v.published) AS fee FROM memberships m JOIN users u ON u.id=m.user_id JOIN membership_roles r ON r.membership_id=m.id LEFT JOIN practitioners p ON p.user_id=u.id AND r.role='doctor' LEFT JOIN affiliations f ON f.practitioner_id=p.id AND f.clinic_id=m.clinic_id WHERE m.clinic_id=$1 AND r.role IN ('doctor','secretary') ORDER BY name`,
                [clinic],
              )
            ).rows
          : [];
        const pending = admin
          ? (
              await c.query(
                `SELECT id,display_name AS name,role FROM activation_invites WHERE clinic_id=$1 AND role<>'patient' AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>now() ORDER BY expires_at`,
                [clinic],
              )
            ).rows
          : [];
        const specialties = admin
          ? (await c.query('SELECT * FROM specialties ORDER BY code')).rows
          : [];
        const rooms = schedule
          ? (
              await c.query(
                'SELECT id,code FROM rooms WHERE clinic_id=$1 AND active ORDER BY code',
                [clinic],
              )
            ).rows
          : [];
        const doctors = schedule
          ? (
              await c.query(
                `SELECT a.id,p.display_name AS name FROM affiliations a JOIN practitioners p ON p.id=a.practitioner_id WHERE a.clinic_id=$1 AND a.published AND ($2::uuid IS NULL OR p.user_id=$2) ORDER BY name`,
                [clinic, admin ? null : user],
              )
            ).rows
          : [];
        const shifts = schedule
          ? (
              await c.query(
                `SELECT s.id,s.affiliation_id,s.room_id,(SELECT json_agg(json_build_object('start',b.starts_at,'end',b.ends_at) ORDER BY b.starts_at) FROM shift_breaks b WHERE b.shift_id=s.id) AS breaks,s.starts_at,s.ends_at,s.duration_min,s.cap,s.reserved_count,p.display_name AS name,r.code,fn_shift_occupied_count(s.clinic_id,s.id) AS booked FROM shifts s JOIN affiliations a ON a.id=s.affiliation_id JOIN practitioners p ON p.id=a.practitioner_id JOIN rooms r ON r.id=s.room_id WHERE s.clinic_id=$1 AND NOT s.closed AND s.ends_at>$2 AND ($3::uuid IS NULL OR p.user_id=$3) ORDER BY s.starts_at`,
                [clinic, now, admin ? null : user],
              )
            ).rows
          : [];
        const slots = desk
          ? (
              await c.query(
                `SELECT s.id,s.starts_at,s.channel,v.id AS service,p.display_name AS name FROM slots s JOIN shifts sh ON sh.id=s.shift_id JOIN affiliations a ON a.id=sh.affiliation_id JOIN practitioners p ON p.id=a.practitioner_id JOIN services v ON v.affiliation_id=a.id WHERE s.clinic_id=$1 AND a.published AND v.published AND NOT sh.closed AND NOT s.blocked AND s.starts_at>$2 AND NOT fn_slot_is_occupied($1,s.id) AND fn_shift_occupied_count($1,sh.id)<sh.cap ORDER BY s.starts_at LIMIT 500`,
                [clinic, now],
              )
            ).rows
          : [];
        return {
          members,
          pending,
          specialties,
          rooms,
          doctors,
          shifts,
          slots,
          now,
        };
      },
    );
  }

  @Post('doctors/create')
  @Header('Cache-Control', 'no-store')
  async createDoctor(@Req() req: AuthedRequest, @Param('clinic') clinic: string, @Body() raw: unknown) {
    return this.createMember(req,clinic,raw,'doctor');
  }

  @Post('secretaries/create')
  @Header('Cache-Control', 'no-store')
  async createSecretary(@Req() req: AuthedRequest, @Param('clinic') clinic: string, @Body() raw: unknown) {
    return this.createMember(req,clinic,raw,'secretary');
  }

  private async createMember(req: AuthedRequest, clinic: string, raw: unknown, role: 'doctor'|'secretary') {
    const { user } = access(req, clinic, 'admin');
    const fields = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(160).toLowerCase(),
      password: z.string().min(12).max(128),
      locale: z.enum(['ar','fr','en']),
    }).strict();
    const x = role === 'doctor' ? parseOrThrow(fields.extend({
      specialty: z.string().trim().min(1).max(80),
      fee: z.number().int().min(0).max(100000000),
    }), raw) : parseOrThrow(fields,raw);
    try {
      return await this.db.withTx({roleContext:'staff', userId:user, clinicId:clinic}, async c => {
        const current = await c.query(
          `SELECT FROM memberships m JOIN membership_roles r ON r.membership_id=m.id
           WHERE m.clinic_id=$1 AND m.user_id=$2 AND m.status='active' AND r.role='clinic_admin'
           FOR SHARE OF m`, [clinic,user]);
        if (!current.rowCount) throw denied();
        const uid = randomUUID(), mid = randomUUID();
        await c.query('INSERT INTO users(id,verified_identifier,display_name,preferred_locale) VALUES($1,$2,$3,$4)',
          [uid,x.email,x.name,x.locale]);
        await c.query('INSERT INTO credentials(user_id,password_hash) VALUES($1,$2)', [uid,hashPassword(x.password)]);
        await c.query('INSERT INTO memberships(id,clinic_id,user_id) VALUES($1,$2,$3)', [mid,clinic,uid]);
        await c.query('INSERT INTO membership_roles(clinic_id,membership_id,role) VALUES($1,$2,$3)', [clinic,mid,role]);
        if ('specialty' in x && 'fee' in x && typeof x.specialty==='string' && typeof x.fee==='number')
          await provisionDoctor(c,clinic,uid,{name:x.name,specialty:x.specialty,fee:x.fee});
        await audit(c,user,clinic,mid,role+'.created');
        return {id:mid};
      });
    } catch(e) {
      if (isPgError(e,'23505') || isPgError(e,'23503')) throw conflict();
      throw e;
    }
  }

  @Post('secretaries/manage')
  @Header('Cache-Control','no-store')
  async manageSecretary(@Req() req: AuthedRequest, @Param('clinic') clinic: string, @Body() raw: unknown) {
    const { user } = access(req,clinic,'admin');
    const common = z.object({id,name:z.string().trim().min(2).max(120),adminPassword:z.string().min(1).max(200)});
    const x = parseOrThrow(z.discriminatedUnion('action',[
      common.extend({action:z.literal('delete'),permanent:z.literal(true)}).strict(),
      common.extend({action:z.literal('edit'),newName:z.string().trim().min(2).max(100),
        email:z.string().trim().email().max(160).toLowerCase().optional(),
        password:z.string().min(12).max(128).optional()}).strict(),
    ]),raw);
    try {
      return await this.db.withTx({roleContext:'staff',userId:user,clinicId:clinic}, async c => {
        const owner = (await c.query<{password_hash:string}>(
          'SELECT password_hash FROM credentials WHERE user_id=$1 FOR SHARE',[user])).rows[0];
        if (!owner || !verifyPassword(x.adminPassword,owner.password_hash)) throw denied();
        const params = x.action==='edit'
          ? [x.newName,x.email??null,x.password ? hashPassword(x.password) : null,false]
          : [null,null,null,true];
        const result = await c.query<{ok:boolean}>(
          'SELECT public.manage_secretary_account($1,$2,$3,$4,$5,$6) AS ok',[x.id,x.name,...params]);
        if (!result.rows[0]?.ok) throw conflict();
        await audit(c,user,clinic,x.id,x.action==='edit'?'secretary.updated':'secretary.deleted');
        return {ok:true};
      });
    } catch(e) {
      if (isPgError(e,'23503') || isPgError(e,'23505')) throw conflict();
      throw e;
    }
  }

  @Post('doctors/edit')
  @Header('Cache-Control','no-store')
  async editDoctor(@Req() req: AuthedRequest, @Param('clinic') clinic: string, @Body() raw: unknown) {
    const { user } = access(req,clinic,'admin');
    const x = parseOrThrow(z.object({id,name:z.string().trim().min(2).max(120),newName:z.string().trim().min(2).max(100),
      email:z.string().trim().email().max(160).toLowerCase().optional(),password:z.string().min(12).max(128).optional(),
      specialty:z.string().trim().min(1).max(80),fee:z.number().int().min(0).max(100000000),adminPassword:z.string().min(1).max(200)}).strict(),raw);
    try {
      return await this.db.withTx({roleContext:'staff',userId:user,clinicId:clinic}, async c=>{
        const owner=(await c.query<{password_hash:string}>('SELECT password_hash FROM credentials WHERE user_id=$1 FOR SHARE',[user])).rows[0];
        if(!owner||!verifyPassword(x.adminPassword,owner.password_hash))throw denied();
        const r=await c.query<{ok:boolean}>('SELECT public.manage_doctor_account($1,$2,$3,$4,$5,$6,$7) AS ok',[x.id,x.name,x.newName,x.email??null,x.password?hashPassword(x.password):null,x.specialty,x.fee]);
        if(!r.rows[0]?.ok)throw conflict();
        await audit(c,user,clinic,x.id,'doctor.updated');return {ok:true};
      });
    } catch(e){if(isPgError(e,'23503')||isPgError(e,'23505'))throw conflict();throw e}
  }

  @Post('doctors/delete')
  @Header('Cache-Control', 'no-store')
  async deleteDoctor(@Req() req: AuthedRequest, @Param('clinic') clinic: string, @Body() raw: unknown) {
    const { user } = access(req, clinic, 'admin');
    const x = parseOrThrow(z.object({
      id, name:z.string().trim().min(2).max(120),
      adminPassword:z.string().min(1).max(200), permanent:z.literal(true),
    }).strict(),raw);
    try {
      return await this.db.withTx({roleContext:'staff',userId:user,clinicId:clinic}, async c => {
        const owner = (await c.query<{password_hash:string}>(
          'SELECT password_hash FROM credentials WHERE user_id=$1 FOR SHARE',[user])).rows[0];
        if (!owner || !verifyPassword(x.adminPassword,owner.password_hash)) throw denied();
        const result = await c.query<{removed:boolean}>(
          'SELECT public.remove_clinic_doctor($1,$2) AS removed',[x.id,x.name]);
        if (!result.rows[0]?.removed) throw conflict();
        await audit(c,user,clinic,x.id,'doctor.deleted');
        return {deleted:true};
      });
    } catch(e) {
      if (isPgError(e,'23503')) throw conflict();
      throw e;
    }
  }

  @Post('invitations')
  @Header('Cache-Control', 'no-store')
  invite(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Body() raw: unknown,
  ) {
    const x = parseOrThrow(staffInvite, raw);
    const { user } = access(
      req,
      clinic,
      x.role === 'patient' ? 'desk' : 'admin',
    );
    return this.db.withTx(
      { roleContext: 'staff', userId: user, clinicId: clinic },
      async (c) => {
        let name: string;
        if (x.role === 'patient') {
          const person = (
            await c.query<{ full_name: string }>(
              'SELECT full_name FROM patients WHERE clinic_id=$1 AND id=$2 FOR UPDATE',
              [clinic, x.patientId],
            )
          ).rows[0];
          if (!person) throw missing();
          if (
            (
              await c.query(
                "SELECT FROM patient_links WHERE patient_id=$1 AND scope='self' AND revoked_at IS NULL",
                [x.patientId],
              )
            ).rowCount
          )
            throw conflict();
          await c.query(
            'UPDATE activation_invites SET revoked_at=now() WHERE patient_id=$1 AND consumed_at IS NULL',
            [x.patientId],
          );
          name = person.full_name;
        } else name = x.name;
        if (
          x.role === 'doctor' &&
          !(
            await c.query('SELECT FROM specialties WHERE code=$1', [
              x.specialty,
            ])
          ).rowCount
        )
          throw missing();
        const code = clinic + '.' + generateOpaqueToken(24),
          inv = randomUUID();
        await c.query(
          `INSERT INTO activation_invites(id,clinic_id,token_digest,issuer,role,display_name,patient_id,specialty,fee,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+interval '24 hours')`,
          [
            inv,
            clinic,
            digestToken(code),
            user,
            x.role,
            name,
            x.role === 'patient' ? x.patientId : null,
            x.role === 'doctor' ? x.specialty : null,
            x.role === 'doctor' ? x.fee : null,
          ],
        );
        await audit(c, user, clinic, inv, 'invitation.created');
        return { id: inv, code };
      },
    );
  }

  @Post('members')
  status(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Body() raw: unknown,
  ) {
    const { user } = access(req, clinic, 'admin');
    const x = parseOrThrow(
      z
        .object({ id, status: z.enum(['active', 'suspended', 'revoked']) })
        .strict(),
      raw,
    );
    return this.db.withTx(
      { roleContext: 'staff', userId: user, clinicId: clinic },
      async (c) => {
        if (x.status === 'revoked') {
          const r = await c.query(
            'UPDATE activation_invites SET revoked_at=now() WHERE id=$1 AND clinic_id=$2 AND consumed_at IS NULL',
            [x.id, clinic],
          );
          if (!r.rowCount) throw missing();
        } else {
          const m = (
            await c.query<{ user_id: string }>(
              `UPDATE memberships m SET status=$1 WHERE m.id=$2 AND m.clinic_id=$3 AND m.user_id<>$4 AND NOT EXISTS(SELECT FROM membership_roles WHERE membership_id=m.id AND role='clinic_admin') RETURNING user_id`,
              [x.status, x.id, clinic, user],
            )
          ).rows[0];
          if (!m) throw missing();
          await c.query(
            'UPDATE affiliations SET published=$1 WHERE clinic_id=$2 AND practitioner_id IN (SELECT id FROM practitioners WHERE user_id=$3)',
            [x.status === 'active', clinic, m.user_id],
          );
          if (x.status === 'suspended')
            await c.query(
              'UPDATE activation_invites SET revoked_at=now() WHERE clinic_id=$1 AND issuer=$2 AND consumed_at IS NULL',
              [clinic, m.user_id],
            );
        }
        await audit(c, user, clinic, x.id, 'membership.' + x.status);
        return { ok: true };
      },
    );
  }

  @Post('patients')
  register(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Body() raw: unknown,
  ) {
    const { user } = access(req, clinic, 'desk'),
      x = parseOrThrow(createClinicPatientSchema, raw);
    return this.db.withTx(
      { roleContext: 'staff', userId: user, clinicId: clinic },
      async (c) => {
        const pid = randomUUID(),
          number = 'P-' + generateOpaqueToken(8);
        await c.query(
          'INSERT INTO patients(id,clinic_id,local_number,full_name,phone,email) VALUES($1,$2,$3,$4,$5,$6)',
          [pid, clinic, number, x.fullName, x.phone, x.email],
        );
        await audit(c, user, clinic, pid, 'patient.registered');
        return { id: pid, name: x.fullName, number };
      },
    );
  }
  @Post('lookup')
  @Header('Cache-Control', 'no-store')
  lookup(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Body() raw: unknown,
  ) {
    const { user } = access(req, clinic, 'desk'),
      x = parseOrThrow(
        z.object({ q: z.string().trim().min(2).max(160) }).strict(),
        raw,
      );
    return this.db.withTx(
      { roleContext: 'staff', userId: user, clinicId: clinic },
      async (c) => {
        const people = (
          await c.query(
            `SELECT id,full_name AS name,local_number AS number,right(phone,3) AS suffix FROM patients WHERE clinic_id=$1 AND (position(lower($2) in lower(full_name))>0 OR phone=$2 OR local_number=$2) ORDER BY full_name LIMIT 15`,
            [clinic, x.q],
          )
        ).rows;
        const visits = (
          await c.query(
            `SELECT a.id,a.patient_id,a.starts_at,a.ticket_number,p.display_name AS name FROM appointments a JOIN shifts s ON s.id=a.shift_id JOIN affiliations f ON f.id=s.affiliation_id JOIN practitioners p ON p.id=f.practitioner_id WHERE a.clinic_id=$1 AND a.status='confirmed' AND a.patient_id=ANY($2::uuid[]) ORDER BY a.starts_at`,
            [clinic, people.map((p) => p.id)],
          )
        ).rows;
        return { people, visits };
      },
    );
  }
  @Post('bookings')
  async book(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Body() raw: unknown,
    @Headers('idempotency-key') key: string,
  ) {
    access(req, clinic, 'desk');
    const x = parseOrThrow(
      z
        .object({
          slotId: id,
          serviceId: id,
          patientId: id,
          source: z.enum(['walk_in', 'phone']),
        })
        .strict(),
      raw,
    );
    return (
      await this.bookings.createBooking(
        req.auth!,
        { slotId: x.slotId, serviceId: x.serviceId },
        key,
        { clinicId: clinic, patientId: x.patientId, source: x.source },
      )
    ).body;
  }
  @Post('shifts/close')
  close(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Body() raw: unknown,
  ) {
    const { user, admin } = access(req, clinic, 'schedule'),
      x = parseOrThrow(z.object({ id }).strict(), raw);
    return this.db.withTx(
      { roleContext: 'staff', userId: user, clinicId: clinic },
      async (c) => {
        const s = await c.query(
          `SELECT s.id FROM shifts s JOIN affiliations a ON a.id=s.affiliation_id JOIN practitioners p ON p.id=a.practitioner_id WHERE s.id=$1 AND s.clinic_id=$2 AND NOT s.closed AND ($3::uuid IS NULL OR p.user_id=$3) AND s.starts_at>$4 FOR UPDATE OF s`,
          [x.id, clinic, admin ? null : user, this.db.clock.now()],
        );
        if (!s.rowCount) throw missing();
        if (
          (
            await c.query(
              "SELECT FROM appointments WHERE shift_id=$1 AND status NOT IN ('canceled','moved')",
              [x.id],
            )
          ).rowCount
        )
          throw conflict();
        await c.query('UPDATE shifts SET closed=true WHERE id=$1', [x.id]);
        await c.query('UPDATE slots SET blocked=true WHERE shift_id=$1', [
          x.id,
        ]);
        await audit(c, user, clinic, x.id, 'shift.closed');
        return { ok: true };
      },
    );
  }
}

@Controller('api/v1')
@UseGuards(SessionGuard)
export class TicketsController {
  constructor(private readonly db: DbService) {}
  @Post('tickets')
  @Header('Cache-Control', 'no-store')
  issue(@Req() req: AuthedRequest, @Body() raw: unknown) {
    const x = parseOrThrow(
      z.object({ appointmentId: id, clinicId: id.optional() }).strict(),
      raw,
    );
    if (x.clinicId) access(req, x.clinicId, 'desk');
    const user = req.auth!.userId;
    return this.db.withTx(
      {
        roleContext: x.clinicId ? 'staff' : 'patient',
        userId: user,
        clinicId: x.clinicId,
      },
      async (c) => {
        const row = (
          await c.query<{
            clinic_id: string;
            ticket_number: string;
            starts_at: Date;
            room: string;
            clinic: string;
            doctor: string;
            time_zone: string;
          }>(
            `SELECT a.clinic_id,a.ticket_number,a.starts_at,r.code AS room,c.name AS clinic,p.display_name AS doctor,s.time_zone
 FROM appointments a JOIN shifts s ON s.id=a.shift_id JOIN rooms r ON r.id=s.room_id
 JOIN affiliations f ON f.id=s.affiliation_id JOIN practitioners p ON p.id=f.practitioner_id JOIN clinics c ON c.id=a.clinic_id
 WHERE a.id=$1 AND a.status='confirmed' AND s.local_date>=($2::timestamptz AT TIME ZONE s.time_zone)::date
 AND ($3::uuid IS NULL OR a.clinic_id=$3) FOR UPDATE OF a`,
            [x.appointmentId, this.db.clock.now(), x.clinicId],
          )
        ).rows[0];
        if (!row) throw missing();
        const token = generateOpaqueToken();
        await c.query(
          `INSERT INTO visit_passes(appointment_id,clinic_id,token_digest,issued_by) VALUES($1,$2,$3,$4)
 ON CONFLICT(appointment_id) DO UPDATE SET token_digest=excluded.token_digest,issued_at=now(),issued_by=excluded.issued_by`,
          [x.appointmentId, row.clinic_id, digestToken(token), user],
        );
        await audit(c, user, row.clinic_id, x.appointmentId, 'ticket.issued');
        return {
          token,
          number: row.ticket_number,
          start: row.starts_at,
          zone: row.time_zone,
          doctor: row.doctor,
          clinic: row.clinic,
          room: row.room,
        };
      },
    );
  }
  @Post('clinics/:clinic/check-ins')
  check(
    @Req() req: AuthedRequest,
    @Param('clinic') clinic: string,
    @Body() raw: unknown,
  ) {
    const { user } = access(req, clinic, 'desk');
    const x = parseOrThrow(
      z.union([
        z.object({ token: z.string().regex(/^[a-zA-Z0-9_-]{43}$/) }).strict(),
        z.object({ appointmentId: id, verified: z.literal(true) }).strict(),
      ]),
      raw,
    );
    return this.db.withTx(
      { roleContext: 'staff', clinicId: clinic, userId: user },
      async (c) => {
        const now = this.db.clock.now();
        const qr = 'token' in x;
        const digest = qr ? digestToken(x.token) : null;
        const row = (
          await c.query<{
            id: string;
            starts_at: Date;
            ticket_number: string;
            status: string;
            today: boolean;
          }>(
            `SELECT a.id,a.starts_at,a.status,a.ticket_number,s.local_date=($4::timestamptz AT TIME ZONE s.time_zone)::date AS today
 FROM appointments a JOIN shifts s ON s.id=a.shift_id
 WHERE a.clinic_id=$1 AND (a.id=$2 OR a.id=(SELECT appointment_id FROM visit_passes WHERE clinic_id=$1 AND token_digest=$3))
 FOR UPDATE OF a`,
            [clinic, qr ? null : x.appointmentId, digest, now],
          )
        ).rows[0];
        if (!row) throw missing();
        if (row.status !== 'confirmed' || !row.today) throw conflict();
        const redeemed = await c.query(
          `UPDATE visit_passes SET redeemed_at=$1 WHERE appointment_id=$2 AND redeemed_at IS NULL AND ($3::text IS NULL OR token_digest=$3)`,
          [now, row.id, digest],
        );
        if (qr && !redeemed.rowCount) throw missing();
        const late = Math.max(
          0,
          Math.floor((now.getTime() - row.starts_at.getTime()) / 60000),
        );
        await c.query(
          "UPDATE appointments SET arrived_at=$1,status='waiting',revision=revision+1 WHERE id=$2",
          [now, row.id],
        );
        await c.query(
          'INSERT INTO arrivals(appointment_id,clinic_id,checked_by,arrived_at,late_minutes,method) VALUES($1,$2,$3,$4,$5,$6)',
          [row.id, clinic, user, now, late, qr ? 'qr' : 'manual'],
        );
        await audit(
          c,
          user,
          clinic,
          row.id,
          qr ? 'arrival.qr' : 'arrival.manual',
        );
        return {
          status: 'waiting',
          number: row.ticket_number,
          lateMinutes: late,
        };
      },
    );
  }
}
