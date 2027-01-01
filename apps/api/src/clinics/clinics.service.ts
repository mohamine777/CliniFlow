import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  type ClinicRole,
  type CreateShiftInput,
} from '@cliniflow/contracts';
import { DbService } from '../db/db.service.js';
import { ApiException } from '../common/api-error.js';
import type { AuthSession } from '../auth/auth.service.js';

@Injectable()
export class ClinicsService {
  constructor(private readonly db: DbService) {}

  private requireMembership(
    session: AuthSession,
    clinicId: string,
    allowedRoles: ClinicRole[],
  ) {
    const membership = session.memberships.find((m) => m.clinicId === clinicId);
    if (!membership) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.FORBIDDEN,
        'No active membership in this clinic',
      );
    }
    const ok = membership.roles.some((r) => allowedRoles.includes(r));
    if (!ok) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.FORBIDDEN,
        'Insufficient clinic role',
      );
    }
    return membership;
  }

  async getOverview(session: AuthSession, clinicId: string) {
    const membership = this.requireMembership(session, clinicId, [
      'clinic_admin',
      'secretary',
      'doctor',
    ]);

    return this.db.withTx(
      { roleContext: 'staff', userId: session.userId, clinicId },
      async (client) => {
        const clinicRes = await client.query<{
          id: string;
          slug: string;
          name: string;
          publication_status: string;
          wilaya: string;
          commune: string;
          address: string;
          time_zone: string;
        }>(
          `SELECT id, slug, name, publication_status, wilaya, commune, address, time_zone
           FROM clinics WHERE id = $1`,
          [clinicId],
        );
        const clinic = clinicRes.rows[0];
        if (!clinic) {
          throw new ApiException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
        }

        const ownSchedule = membership.roles.includes('doctor') &&
          !membership.roles.includes('clinic_admin') && !membership.roles.includes('secretary');
        const countRes=await client.query<{cnt:number}>(`SELECT COUNT(*)::int AS cnt FROM patients p WHERE p.clinic_id=$1 AND ($2::uuid IS NULL OR EXISTS(SELECT FROM appointments a JOIN shifts sh ON sh.id=a.shift_id JOIN affiliations f ON f.id=sh.affiliation_id JOIN practitioners d ON d.id=f.practitioner_id WHERE a.clinic_id=p.clinic_id AND a.patient_id=p.id AND d.user_id=$2 AND a.status NOT IN ('canceled','moved')))`,[clinicId,ownSchedule?session.userId:null]);
        const apptsRes=await client.query<{cnt:number}>(`SELECT COUNT(*)::int AS cnt FROM appointments a JOIN shifts sh ON sh.id=a.shift_id JOIN affiliations f ON f.id=sh.affiliation_id JOIN practitioners p ON p.id=f.practitioner_id WHERE a.clinic_id=$1 AND a.status='confirmed' AND a.starts_at>=$2 AND ($3::uuid IS NULL OR p.user_id=$3)`,[clinicId,this.db.clock.now(),ownSchedule?session.userId:null]);
        // Overview and counts follow the same practitioner scope.
        const upcoming = await client.query<{
          start: Date;
          practitioner: string;
          room: string;
        }>(
          `SELECT a.starts_at AS start, p.display_name AS practitioner, r.code AS room
             FROM appointments a
             JOIN shifts s ON (s.clinic_id, s.id) = (a.clinic_id, a.shift_id)
             JOIN rooms r ON (r.clinic_id, r.id) = (s.clinic_id, s.room_id)
             JOIN affiliations f ON (f.clinic_id, f.id) = (s.clinic_id, s.affiliation_id)
             JOIN practitioners p ON p.id = f.practitioner_id
            WHERE a.clinic_id = $1 AND a.status = 'confirmed' AND a.starts_at >= $2
              AND ($3::uuid IS NULL OR p.user_id = $3)
            ORDER BY a.starts_at, a.id LIMIT 8`,
          [
            clinicId,
            this.db.clock.now().toISOString(),
            ownSchedule ? session.userId : null,
          ],
        );
        return {
          upcoming: upcoming.rows,
          clinic: {
            id: clinic.id,
            slug: clinic.slug,
            name: clinic.name,
            publicationStatus: clinic.publication_status,
            wilaya: clinic.wilaya,
            commune: clinic.commune,
            address: clinic.address,
            timeZone: clinic.time_zone,
          },
          patientCount: countRes.rows[0]?.cnt ?? 0,
          confirmedAppointments: apptsRes.rows[0]?.cnt ?? 0,
        };
      },
    );
  }

  async getPatientById(
    session: AuthSession,
    clinicId: string,
    patientId: string,
  ) {
    // Platform operator has NO default clinical/patient access (T02)
    const membership=this.requireMembership(session, clinicId, [
      'clinic_admin',
      'secretary',
      'doctor',
    ]);
    const ownOnly=!membership.roles.some(r=>r==='clinic_admin'||r==='secretary');

    return this.db.withTx(
      { roleContext: 'staff', userId: session.userId, clinicId },
      async (client) => {
        const res = await client.query<{
          id: string;
          clinic_id: string;
          local_number: string;
          full_name: string;
        }>(
          `SELECT id, clinic_id, local_number, full_name
           FROM patients
           WHERE id = $1 AND clinic_id = $2 AND (NOT $3::boolean OR EXISTS(SELECT FROM appointments a JOIN shifts sh ON sh.id=a.shift_id JOIN affiliations f ON f.id=sh.affiliation_id JOIN practitioners p ON p.id=f.practitioner_id WHERE a.patient_id=patients.id AND a.clinic_id=patients.clinic_id AND p.user_id=$4 AND a.status IN ('confirmed','waiting','called','consulting','completed')))`,
          [patientId, clinicId, ownOnly,session.userId],
        );
        const patient = res.rows[0];
        if (!patient) {
          throw new ApiException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
        }
        return {
          id: patient.id,
          clinicId: patient.clinic_id,
          localNumber: patient.local_number,
          fullName: patient.full_name,
        };
      },
    );
  }

  async createShift(
    session: AuthSession,
    clinicId: string,
    template: CreateShiftInput,
  ) {
    const scope = this.requireMembership(session, clinicId, [
      'clinic_admin',
      'doctor',
    ]);

    return this.db.withTx(
      { roleContext: 'staff', userId: session.userId, clinicId },
      async (client) => {
        if (template.replaceId) {
          const prev = await client.query(
            `SELECT id FROM shifts WHERE clinic_id=$1 AND id=$2 AND affiliation_id=$3 AND starts_at>$4 AND NOT closed FOR UPDATE`,
            [
              clinicId,
              template.replaceId,
              template.affiliationId,
              this.db.clock.now(),
            ],
          );
          if (
            !prev.rowCount ||
            (
              await client.query(
                "SELECT FROM appointments WHERE shift_id=$1 AND status NOT IN ('canceled','moved')",
                [template.replaceId],
              )
            ).rowCount
          )
            throw new ApiException(409, ERROR_CODES.REVISION_CONFLICT);
          await client.query(
            'UPDATE slots SET blocked=true WHERE shift_id=$1',
            [template.replaceId],
          );
          await client.query('UPDATE shifts SET closed=true WHERE id=$1', [
            template.replaceId,
          ]);
          await client.query(
            "INSERT INTO audit_events(id,actor_user_id,clinic_id,object_type,object_id,action) VALUES(gen_random_uuid(),$1,$2,'shift',$3,'shift.replaced')",
            [session.userId, clinicId, template.replaceId],
          );
        }
        const series: { id: string; slotIds: string[] }[] = [];
        for (let week = 0; week < template.weeks; week++) {
          // Pilot clinics use Africa/Algiers, UTC+1 year round.
          const advance = (value: string) =>
            new Date(Date.parse(value) + week * 7 * 86400000).toISOString();
          const input = {
            ...template,
            localDate: advance(template.localDate + 'T12:00:00Z').slice(0, 10),
            startsAt: advance(template.startsAt),
            endsAt: advance(template.endsAt),
            breaks: template.breaks.map((b) => ({
              startsAt: advance(b.startsAt),
              endsAt: advance(b.endsAt),
            })),
          };
          const startMs = new Date(input.startsAt).getTime();
          const endMs = new Date(input.endsAt).getTime();
          if (
            endMs <= startMs ||
            startMs <= this.db.clock.now().getTime() ||
            endMs - startMs > 86400000 ||
            input.breaks.some(
              (b) =>
                Date.parse(b.startsAt) < startMs ||
                Date.parse(b.endsAt) > endMs ||
                Date.parse(b.startsAt) >= Date.parse(b.endsAt),
            )
          ) {
            throw new ApiException(
              HttpStatus.UNPROCESSABLE_ENTITY,
              ERROR_CODES.VALIDATION_ERROR,
              'Shift end must be after start',
            );
          }

          const affRes = await client.query<{
            id: string;
            practitioner_id: string;
            time_zone: string;
          }>(
            `SELECT a.id, a.practitioner_id, c.time_zone
           FROM affiliations a
           JOIN clinics c ON c.id = a.clinic_id
           JOIN practitioners p ON p.id=a.practitioner_id
           WHERE a.id=$1 AND a.clinic_id=$2 AND a.published AND ($3::uuid IS NULL OR p.user_id=$3)
           AND ($4::timestamptz AT TIME ZONE c.time_zone)::date::text=$5
           AND (($6::timestamptz-interval '1 millisecond') AT TIME ZONE c.time_zone)::date::text=$5
           AND EXISTS(SELECT FROM rooms WHERE id=$7 AND clinic_id=$2 AND active) FOR SHARE OF a`,
            [
              input.affiliationId,
              clinicId,
              scope.roles.includes('clinic_admin') ? null : session.userId,
              input.startsAt,
              input.localDate,
              input.endsAt,
              input.roomId,
            ],
          );
          const aff = affRes.rows[0];
          if (!aff) {
            throw new ApiException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
          }

          const locks = await client.query(
            `SELECT id FROM resources WHERE active AND ((kind='practitioner' AND owner_ref=$1) OR (kind='room' AND owner_ref=$2)) ORDER BY id FOR UPDATE`,
            [aff.practitioner_id, input.roomId],
          );
          if (locks.rowCount !== 2)
            throw new ApiException(422, ERROR_CODES.VALIDATION_ERROR);
          const busy = await client.query(
            `SELECT fn_busy_shift($1,$2,$3,$4) OR EXISTS(SELECT FROM resources WHERE id=ANY($5::uuid[]) AND fn_has_resource_conflict(id,$3,$4)) AS busy`,
            [
              aff.practitioner_id,
              input.roomId,
              input.startsAt,
              input.endsAt,
              locks.rows.map((r) => r.id),
            ],
          );
          if (busy.rows[0].busy)
            throw new ApiException(409, ERROR_CODES.PRACTITIONER_CONFLICT);
          if (input.reservedCount > input.cap)
            throw new ApiException(422, ERROR_CODES.VALIDATION_ERROR);
          const shiftId = crypto.randomUUID();
          await client.query(
            `INSERT INTO shifts (
             id, clinic_id, affiliation_id, room_id, local_date, time_zone,
             starts_at, ends_at, duration_min, cap, reserved_count, mode, version
           ) VALUES (
             $1, $2, $3, $4, $5::date, $6,
             $7::timestamptz, $8::timestamptz, $9, $10, $11, 'timed_slot', 1
           )`,
            [
              shiftId,
              clinicId,
              input.affiliationId,
              input.roomId,
              input.localDate,
              aff.time_zone,
              input.startsAt,
              input.endsAt,
              input.durationMinutes,
              input.cap,
              input.reservedCount,
            ],
          );

          const slotIds: string[] = [];
          const durationMs = input.durationMinutes * 60 * 1000;
          for (let t = startMs; t + durationMs <= endMs; t += durationMs) {
            const sStart = t;
            const sEnd = t + durationMs;
            const overlapsBreak = input.breaks.some((b) => {
              const bStart = new Date(b.startsAt).getTime();
              const bEnd = new Date(b.endsAt).getTime();
              return sStart < bEnd && sEnd > bStart;
            });
            if (overlapsBreak) continue;
            if (slotIds.length === input.cap) break;

            const slotId = crypto.randomUUID();
            slotIds.push(slotId);
            await client.query(
              `INSERT INTO slots (id, clinic_id, shift_id, starts_at, ends_at, channel, blocked)
             VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, false)`,
              [
                slotId,
                clinicId,
                shiftId,
                new Date(sStart).toISOString(),
                new Date(sEnd).toISOString(),
                slotIds.length > input.cap - input.reservedCount
                  ? 'reserved_walk_in'
                  : 'public',
              ],
            );
          }

          if (slotIds.length < input.cap)
            throw new ApiException(422, ERROR_CODES.VALIDATION_ERROR);
          for (const b of input.breaks)
            await client.query(
              'INSERT INTO shift_breaks(id,clinic_id,shift_id,starts_at,ends_at) VALUES(gen_random_uuid(),$1,$2,$3,$4)',
              [clinicId, shiftId, b.startsAt, b.endsAt],
            );
          await client.query(
            `INSERT INTO audit_events (id, actor_user_id, clinic_id, object_type, object_id, action, metadata)
           VALUES ($1, $2, $3, 'shift', $4, 'shift.created', $5::jsonb)`,
            [
              crypto.randomUUID(),
              session.userId,
              clinicId,
              shiftId,
              JSON.stringify({ slotCount: slotIds.length }),
            ],
          );

          series.push({ id: shiftId, slotIds });
        }
        return { ...series[0], series };
      },
    );
  }
}
