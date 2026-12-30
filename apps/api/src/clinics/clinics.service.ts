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

        const countRes = await client.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM patients WHERE clinic_id = $1`,
          [clinicId],
        );
        const apptsRes = await client.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM appointments WHERE clinic_id = $1 AND status = 'confirmed'`,
          [clinicId],
        );

        // Only operational information, scoped to the active clinic and practitioner.
        const ownSchedule = membership.roles.includes('doctor') && !membership.roles.includes('clinic_admin') && !membership.roles.includes('secretary');
        const upcoming = await client.query<{start: Date; practitioner: string; room: string}>(
          `SELECT a.starts_at AS start, p.display_name AS practitioner, r.code AS room
             FROM appointments a
             JOIN shifts s ON (s.clinic_id, s.id) = (a.clinic_id, a.shift_id)
             JOIN rooms r ON (r.clinic_id, r.id) = (s.clinic_id, s.room_id)
             JOIN affiliations f ON (f.clinic_id, f.id) = (s.clinic_id, s.affiliation_id)
             JOIN practitioners p ON p.id = f.practitioner_id
            WHERE a.clinic_id = $1 AND a.status = 'confirmed' AND a.starts_at >= $2
              AND ($3::uuid IS NULL OR p.user_id = $3)
            ORDER BY a.starts_at, a.id LIMIT 8`,
          [clinicId, this.db.clock.now().toISOString(), ownSchedule ? session.userId : null],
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
    this.requireMembership(session, clinicId, [
      'clinic_admin',
      'secretary',
      'doctor',
    ]);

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
           WHERE id = $1 AND clinic_id = $2`,
          [patientId, clinicId],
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
    input: CreateShiftInput,
  ) {
    this.requireMembership(session, clinicId, ['clinic_admin', 'doctor']);

    const startMs = new Date(input.startsAt).getTime();
    const endMs = new Date(input.endsAt).getTime();
    if (endMs <= startMs) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ERROR_CODES.VALIDATION_ERROR,
        'Shift end must be after start',
      );
    }

    return this.db.withTx(
      { roleContext: 'staff', userId: session.userId, clinicId },
      async (client) => {
        const affRes = await client.query<{
          id: string;
          practitioner_id: string;
          time_zone: string;
        }>(
          `SELECT a.id, a.practitioner_id, c.time_zone
           FROM affiliations a
           JOIN clinics c ON c.id = a.clinic_id
           WHERE a.id = $1 AND a.clinic_id = $2`,
          [input.affiliationId, clinicId],
        );
        const aff = affRes.rows[0];
        if (!aff) {
          throw new ApiException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
        }

        // Lock practitioner resource & check conflict across ALL clinics without disclosing details (T06)
        const pracResource = await client.query<{ id: string }>(
          `SELECT id FROM resources
           WHERE kind = 'practitioner' AND owner_ref = $1
           FOR UPDATE`,
          [aff.practitioner_id],
        );
        const resId = pracResource.rows[0]?.id;
        if (resId) {
          const conflictRes = await client.query<{ conflict: boolean }>(
            `SELECT fn_has_resource_conflict($1, $2::timestamptz, $3::timestamptz) AS conflict`,
            [resId, input.startsAt, input.endsAt],
          );
          if (conflictRes.rows[0]?.conflict) {
            throw new ApiException(
              HttpStatus.CONFLICT,
              ERROR_CODES.PRACTITIONER_CONFLICT,
              'Practitioner has a scheduling conflict in this interval',
            );
          }
        }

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

          const slotId = crypto.randomUUID();
          slotIds.push(slotId);
          await client.query(
            `INSERT INTO slots (id, clinic_id, shift_id, starts_at, ends_at, channel, blocked)
             VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'public', false)`,
            [
              slotId,
              clinicId,
              shiftId,
              new Date(sStart).toISOString(),
              new Date(sEnd).toISOString(),
            ],
          );
        }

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

        return { id: shiftId, slotIds };
      },
    );
  }
}
