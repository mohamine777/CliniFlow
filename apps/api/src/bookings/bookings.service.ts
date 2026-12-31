import { HttpStatus, Injectable } from '@nestjs/common';
import type pg from 'pg';
import {
  ERROR_CODES,
  type BookingResponse,
  type CancelBookingInput,
  type CreateBookingInput,
} from '@cliniflow/contracts';
import { DbService } from '../db/db.service.js';
import {
  ApiException,
  isPgError,
  pgConstraintName,
} from '../common/api-error.js';
import { AuthService, type AuthSession } from '../auth/auth.service.js';

const CREATE_ROUTE_KEY = 'POST /api/v1/me/bookings';

@Injectable()
export class BookingsService {
  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
  ) {}

  async createBooking(
    session: AuthSession,
    input: CreateBookingInput,
    idemKey: string,
    desk?: { clinicId: string; patientId: string; source: 'phone' | 'walk_in' },
    move?: { id: string; revision: number },
    offer?: string,
  ): Promise<{ status: number; body: BookingResponse }> {
    if (!idemKey || idemKey.trim().length < 4 || idemKey.length > 128) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ERROR_CODES.IDEMPOTENCY_KEY_REQUIRED,
        'Idempotency-Key header is required',
      );
    }
    if (
      desk &&
      !session.memberships.some(
        (m) =>
          m.clinicId === desk.clinicId &&
          m.roles.some(
            (role) => role === 'secretary' || role === 'clinic_admin',
          ),
      )
    )
      throw new ApiException(403, ERROR_CODES.FORBIDDEN);
    const routeKey = desk
      ? 'POST /clinics/' + desk.clinicId + '/bookings'
      : move
        ? CREATE_ROUTE_KEY + '/' + move.id + '/reschedule'
        : offer
          ? 'claim/' + offer
          : CREATE_ROUTE_KEY;
    const payloadDigest = this.auth.digestPayload(
      desk ? { ...input, ...desk } : move ? { ...input, ...move } : input,
    );
    const now = this.db.clock.now();

    // Step 1: check existing idempotency replay and resolve clinicId from offered slot
    const pre = await this.db.withTx(
      {
        roleContext: desk ? 'staff' : 'public',
        clinicId: desk?.clinicId,
        userId: session.userId,
      },
      async (client) => {
        const existingKey = await client.query<{
          payload_digest: string;
          response_status: number;
          response_body: BookingResponse;
        }>(
          `SELECT payload_digest, response_status, response_body
           FROM request_keys
           WHERE actor_user_id = $1 AND route = $2 AND idem_key = $3`,
          [session.userId, routeKey, idemKey],
        );
        if (existingKey.rows[0]) {
          const row = existingKey.rows[0];
          if (row.payload_digest !== payloadDigest) {
            throw new ApiException(
              HttpStatus.CONFLICT,
              ERROR_CODES.IDEMPOTENCY_CONFLICT,
              'Idempotency-Key reused with different payload',
            );
          }
          return {
            replay: { status: row.response_status, body: row.response_body },
          };
        }

        const slotMeta = await client.query<{
          clinic_id: string;
          shift_id: string;
          slot_id: string;
          affiliation_id: string;
        }>(
          `SELECT s.clinic_id, s.shift_id, s.id AS slot_id, sh.affiliation_id
           FROM slots s
           JOIN shifts sh ON sh.id = s.shift_id AND sh.clinic_id = s.clinic_id
           JOIN affiliations a ON a.id = sh.affiliation_id AND a.clinic_id = s.clinic_id
           JOIN clinics c ON c.id = s.clinic_id
           WHERE s.id = $1
             AND (s.channel='public' OR $2::boolean)
             AND s.blocked = false
             AND a.published = true
             AND c.publication_status = 'published'`,
          [input.slotId, desk?.source === 'walk_in'],
        );

        return { replay: null, meta: slotMeta.rows[0] ?? null };
      },
    );

    if (pre.replay) return pre.replay;
    if (!pre.meta || (desk && desk.clinicId !== pre.meta.clinic_id)) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
        'Offered slot not found',
      );
    }

    const { clinic_id: clinicId, shift_id: shiftId } = pre.meta;

    // Step 2: transactional lock, validation, allocation, audit, outbox, replay key
    try {
      return await this.db.withTx(
        {
          roleContext: desk ? 'staff' : 'booking',
          userId: session.userId,
          clinicId,
        },
        async (client) => {
          // Re-check idempotency inside transaction for concurrent retries
          const keyRow = await client.query<{
            payload_digest: string;
            response_status: number;
            response_body: BookingResponse;
          }>(
            `SELECT payload_digest, response_status, response_body
             FROM request_keys
             WHERE actor_user_id = $1 AND route = $2 AND idem_key = $3`,
            [session.userId, routeKey, idemKey],
          );
          if (keyRow.rows[0]) {
            if (keyRow.rows[0].payload_digest !== payloadDigest) {
              throw new ApiException(
                HttpStatus.CONFLICT,
                ERROR_CODES.IDEMPOTENCY_CONFLICT,
              );
            }
            return {
              status: keyRow.rows[0].response_status,
              body: keyRow.rows[0].response_body,
            };
          }

          // Moving releases the old capacity inside this transaction only.
          let previousPatient: string | undefined;
          if (move) {
            await client.query(
              "SELECT set_config('app.role_context','patient',true)",
            );
            const old = (
              await client.query(
                `SELECT a.slot_id,a.patient_id,a.service_id,a.status,a.starts_at,a.revision
             FROM appointments a JOIN patient_links l ON l.patient_id=a.patient_id AND l.clinic_id=a.clinic_id
             WHERE a.id=$1 AND a.clinic_id=$2 AND l.user_id=$3 AND l.scope='self' AND l.revoked_at IS NULL FOR UPDATE OF a`,
                [move.id, clinicId, session.userId],
              )
            ).rows[0];
            if (!old) throw new ApiException(404, 'NOT_FOUND');
            if (
              old.status !== 'confirmed' ||
              old.revision !== move.revision ||
              old.starts_at <= now ||
              old.service_id !== input.serviceId ||
              old.slot_id === input.slotId
            )
              throw new ApiException(409, 'REVISION_CONFLICT');
            previousPatient = old.patient_id;
            for (const sid of [old.slot_id, input.slotId].sort())
              await client.query(
                'SELECT pg_advisory_xact_lock(hashtextextended($1,6))',
                [sid],
              );
            await client.query(
              "UPDATE appointments SET status='moved',revision=revision+1 WHERE id=$1",
              [move.id],
            );
            await client.query(
              'UPDATE reservations SET active=false WHERE appointment_id=$1 AND active',
              [move.id],
            );
            await client.query('SELECT advance_wait($1,$2)', [
              old.slot_id,
              now,
            ]);
            await client.query(
              "SELECT set_config('app.role_context','booking',true)",
            );
          }
          await client.query('SELECT advance_wait($1,$2)', [input.slotId, now]);
          if (offer) {
            const result = await client.query(
              `UPDATE wait_entries SET state='claimed' WHERE id=$1 AND user_id=$2 AND slot_id=$3 AND service_id=$4 AND state='offered' AND until_at>$5`,
              [offer, session.userId, input.slotId, input.serviceId, now],
            );
            if (!result.rowCount)
              throw new ApiException(409, 'REVISION_CONFLICT');
          } else if (
            (
              await client.query('SELECT wait_blocked($1) AS held', [
                input.slotId,
              ])
            ).rows[0].held
          )
            throw new ApiException(409, 'SLOT_TAKEN');
          // Lock shift FIRST, then slot (deterministic lock order per DATABASE.md)
          const shiftRes = await client.query<{
            id: string;
            affiliation_id: string;
            room_id: string;
            local_date: string;
            time_zone: string;
            cap: number;
            reserved_count: number;
          }>(
            `SELECT id, affiliation_id, room_id, local_date::text AS local_date,
                    time_zone, cap, reserved_count
             FROM shifts
             WHERE id = $1 AND clinic_id = $2
             FOR UPDATE`,
            [shiftId, clinicId],
          );
          const shift = shiftRes.rows[0];
          if (!shift) {
            throw new ApiException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
          }

          const slotRes = await client.query<{
            id: string;
            starts_at: Date;
            ends_at: Date;
            blocked: boolean;
            channel: string;
          }>(
            `SELECT id, starts_at, ends_at, blocked, channel
             FROM slots
             WHERE id = $1 AND clinic_id = $2 AND shift_id = $3
             FOR UPDATE`,
            [input.slotId, clinicId, shiftId],
          );
          const slot = slotRes.rows[0];
          if (
            !slot ||
            slot.blocked ||
            (slot.channel !== 'public' && desk?.source !== 'walk_in') ||
            new Date(slot.starts_at).getTime() <= now.getTime()
          ) {
            const alts = await this.findAlternatives(
              client,
              clinicId,
              shift.affiliation_id,
              shift.local_date,
              now.toISOString(),
            );
            throw new ApiException(
              HttpStatus.CONFLICT,
              ERROR_CODES.SLOT_UNAVAILABLE,
              'Slot is no longer available',
              alts,
            );
          }

          // Validate service belongs to this clinic & affiliation
          const svcRes = await client.query<{
            id: string;
            name_en: string;
            price_centimes: number;
            clinic_name: string;
            doctor_name: string;
            practitioner_id: string;
            ticket_prefix: string;
            room_code: string;
          }>(
            `SELECT sv.id, sv.name_en, sv.price_centimes,
                    c.name AS clinic_name, coalesce(a.public_name,p.display_name) AS doctor_name,
                    p.id AS practitioner_id, a.ticket_prefix, r.code AS room_code
             FROM services sv
             JOIN affiliations a ON a.id = sv.affiliation_id AND a.clinic_id = sv.clinic_id
             JOIN clinics c ON c.id = sv.clinic_id
             JOIN practitioners p ON p.id = a.practitioner_id
             JOIN rooms r ON r.id = $4 AND r.clinic_id = sv.clinic_id
             WHERE sv.id = $1 AND sv.clinic_id = $2 AND sv.affiliation_id = $3 AND sv.published = true AND a.published AND c.publication_status='published'`,
            [input.serviceId, clinicId, shift.affiliation_id, shift.room_id],
          );
          const svc = svcRes.rows[0];
          if (!svc) {
            throw new ApiException(
              HttpStatus.UNPROCESSABLE_ENTITY,
              ERROR_CODES.VALIDATION_ERROR,
              'Service does not match offered slot',
            );
          }

          // Check slot occupancy under lock via privacy-safe SECURITY DEFINER helper
          const slotTakenRes = await client.query<{ occupied: boolean }>(
            `SELECT fn_slot_is_occupied($1, $2) AS occupied`,
            [clinicId, slot.id],
          );
          if (slotTakenRes.rows[0]?.occupied) {
            const alts = await this.findAlternatives(
              client,
              clinicId,
              shift.affiliation_id,
              shift.local_date,
              now.toISOString(),
            );
            throw new ApiException(
              HttpStatus.CONFLICT,
              ERROR_CODES.SLOT_TAKEN,
              'This slot was just taken',
              alts,
            );
          }

          // Check shift capacity under lock via privacy-safe SECURITY DEFINER helper
          const capRes = await client.query<{ cnt: number }>(
            `SELECT fn_shift_occupied_count($1, $2) AS cnt`,
            [clinicId, shiftId],
          );
          if ((capRes.rows[0]?.cnt ?? 0) >= shift.cap) {
            throw new ApiException(
              HttpStatus.CONFLICT,
              ERROR_CODES.SHIFT_FULL,
              'Shift has reached capacity',
            );
          }

          // Find or create verified self patient record for this clinic
          let patientId: string;
          if (desk) {
            const person = await client.query(
              'SELECT id FROM patients WHERE clinic_id=$1 AND id=$2',
              [clinicId, desk.patientId],
            );
            if (!person.rowCount)
              throw new ApiException(404, ERROR_CODES.NOT_FOUND);
            patientId = desk.patientId;
          } else if (previousPatient) {
            patientId = previousPatient;
          } else {
            const linkRes = await client.query<{ patient_id: string }>(
              `SELECT patient_id FROM patient_links
             WHERE clinic_id = $1 AND user_id = $2 AND scope = 'self' AND revoked_at IS NULL
             LIMIT 1`,
              [clinicId, session.userId],
            );
            if (linkRes.rows[0]) {
              patientId = linkRes.rows[0].patient_id;
            } else {
              patientId = crypto.randomUUID();
              const localNo = `WEB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
              await client.query(
                `INSERT INTO patients (id, clinic_id, local_number, full_name)
               VALUES ($1, $2, $3, $4)`,
                [patientId, clinicId, localNo, session.displayName],
              );
              await client.query(
                `INSERT INTO patient_links (id, clinic_id, patient_id, user_id, scope)
               VALUES ($1, $2, $3, $4, 'self')`,
                [crypto.randomUUID(), clinicId, patientId, session.userId],
              );
            }
          }
          // Disallow duplicate non-released patient/shift booking
          const dupRes = await client.query(
            `SELECT 1 FROM appointments
             WHERE clinic_id = $1 AND patient_id = $2 AND shift_id = $3
               AND status NOT IN ('canceled', 'moved')`,
            [clinicId, patientId, shiftId],
          );
          if (dupRes.rowCount && dupRes.rowCount > 0) {
            throw new ApiException(
              HttpStatus.CONFLICT,
              ERROR_CODES.DUPLICATE_SHIFT_BOOKING,
              'You already have an active booking in this session',
            );
          }

          // Lock practitioner + room resources in deterministic UUID order
          const resourcesRes = await client.query<{ id: string; kind: string }>(
            `SELECT id, kind FROM resources
             WHERE (kind = 'practitioner' AND owner_ref = $1)
                OR (kind = 'room' AND owner_ref = $2)
             ORDER BY id ASC
             FOR UPDATE`,
            [svc.practitioner_id, shift.room_id],
          );
          const pracRes = resourcesRes.rows.find(
            (r) => r.kind === 'practitioner',
          );
          const roomRes = resourcesRes.rows.find((r) => r.kind === 'room');
          if (!pracRes || !roomRes) {
            throw new ApiException(
              HttpStatus.INTERNAL_SERVER_ERROR,
              ERROR_CODES.INTERNAL_ERROR,
            );
          }

          // Cross-clinic conflict check returning ONLY boolean (no clinic A leakage!)
          for (const res of [pracRes, roomRes]) {
            const conflictRes = await client.query<{ conflict: boolean }>(
              `SELECT fn_has_resource_conflict($1, $2::timestamptz, $3::timestamptz) AS conflict`,
              [
                res.id,
                new Date(slot.starts_at).toISOString(),
                new Date(slot.ends_at).toISOString(),
              ],
            );
            if (conflictRes.rows[0]?.conflict) {
              throw new ApiException(
                HttpStatus.CONFLICT,
                ERROR_CODES.PRACTITIONER_CONFLICT,
                'This time is unavailable',
              );
            }
          }

          // Allocate daily ticket number atomically (never COUNT+1)
          const counterRes = await client.query<{ last_value: number }>(
            `INSERT INTO daily_counters (clinic_id, local_date, prefix, last_value)
             VALUES ($1, $2::date, $3, 1)
             ON CONFLICT (clinic_id, local_date, prefix)
             DO UPDATE SET last_value = daily_counters.last_value + 1
             RETURNING last_value`,
            [clinicId, shift.local_date, svc.ticket_prefix],
          );
          const seq = counterRes.rows[0]?.last_value ?? 1;
          const ticketNumber = `${svc.ticket_prefix}-${String(seq).padStart(3, '0')}`;

          const appointmentId = crypto.randomUUID();
          const startIso = new Date(slot.starts_at).toISOString();
          const endIso = new Date(slot.ends_at).toISOString();

          await client.query(
            `INSERT INTO appointments (
               id, clinic_id, patient_id, shift_id, slot_id, service_id,
               source, status, booked_by_user_id, starts_at, ends_at,
               revision, fee_centimes_snapshot, ticket_number, moved_from
             ) VALUES (
               $1, $2, $3, $4, $5, $6,
               $12, 'confirmed', $7, $8::timestamptz, $9::timestamptz,
               1, $10, $11, $13
             )`,
            [
              appointmentId,
              clinicId,
              patientId,
              shiftId,
              slot.id,
              svc.id,
              session.userId,
              startIso,
              endIso,
              svc.price_centimes,
              ticketNumber,
              desk?.source ?? 'online',
              move?.id ?? null,
            ],
          );

          if (move)
            await client.query(
              `INSERT INTO audit_events(id,actor_user_id,clinic_id,object_type,object_id,action,metadata) VALUES(gen_random_uuid(),$1,$2,'appointment',$3,'booking.moved',$4)`,
              [
                session.userId,
                clinicId,
                move.id,
                { replacement: appointmentId },
              ],
            );
          // Active reservations for practitioner and room (btree_gist backstop)
          await client.query(
            `INSERT INTO reservations (id, resource_id, clinic_id, appointment_id, start_at, end_at, kind, active)
             VALUES
               ($1, $3, $5, $6, $7::timestamptz, $8::timestamptz, 'appointment', true),
               ($2, $4, $5, $6, $7::timestamptz, $8::timestamptz, 'appointment', true)`,
            [
              crypto.randomUUID(),
              crypto.randomUUID(),
              pracRes.id,
              roomRes.id,
              clinicId,
              appointmentId,
              startIso,
              endIso,
            ],
          );

          const body: BookingResponse = {
            id: appointmentId,
            status: 'confirmed',
            start: startIso,
            end: endIso,
            timeZone: shift.time_zone,
            clinicName: svc.clinic_name,
            doctorName: svc.doctor_name,
            serviceName: svc.name_en,
            room: svc.room_code,
            feeCentimes: Number(svc.price_centimes),
            ticketNumber,
            revision: 1,
          };

          await client.query(
            `INSERT INTO audit_events (id, actor_user_id, clinic_id, object_type, object_id, action, metadata)
             VALUES ($1, $2, $3, 'appointment', $4, 'booking.confirmed', $5::jsonb)`,
            [
              crypto.randomUUID(),
              session.userId,
              clinicId,
              appointmentId,
              JSON.stringify({ ticketNumber, slotId: slot.id }),
            ],
          );

          await client.query(
            `INSERT INTO outbox_events (id, clinic_id, event_type, event_version, payload)
             VALUES ($1, $2, 'booking.changed', 1, $3::jsonb)`,
            [
              crypto.randomUUID(),
              clinicId,
              JSON.stringify({
                bookingId: appointmentId,
                clinicId,
                status: 'confirmed',
                revision: 1,
                occurredAt: now.toISOString(),
              }),
            ],
          );

          await client.query(
            `INSERT INTO request_keys (id, actor_user_id, route, idem_key, payload_digest, response_status, response_body)
             VALUES ($1, $2, $3, $4, $5, 201, $6::jsonb)`,
            [
              crypto.randomUUID(),
              session.userId,
              routeKey,
              idemKey,
              payloadDigest,
              JSON.stringify(body),
            ],
          );

          return { status: HttpStatus.CREATED, body };
        },
      );
    } catch (err) {
      if (err instanceof ApiException) throw err;
      if (isPgError(err, '23505')) {
        const constraint = pgConstraintName(err);
        if (constraint === 'idx_appointments_active_patient_shift') {
          throw new ApiException(
            HttpStatus.CONFLICT,
            ERROR_CODES.DUPLICATE_SHIFT_BOOKING,
          );
        }
        throw new ApiException(HttpStatus.CONFLICT, ERROR_CODES.SLOT_TAKEN);
      }
      if (isPgError(err, '23P01')) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          ERROR_CODES.PRACTITIONER_CONFLICT,
        );
      }
      throw err;
    }
  }

  async listMyBookings(session: AuthSession): Promise<BookingResponse[]> {
    return this.db.withTx(
      { roleContext: 'patient', userId: session.userId },
      async (client) => {
        const res = await client.query<{
          id: string;
          status: string;
          starts_at: Date;
          ends_at: Date;
          time_zone: string;
          clinic_name: string;
          doctor_name: string;
          service_name: string;
          room_code: string;
          fee_centimes_snapshot: number;
          ticket_number: string;
          revision: number;
        }>(
          `SELECT
             ap.id, ap.status, ap.starts_at, ap.ends_at, sh.time_zone,
             c.name AS clinic_name, coalesce(a.public_name,p.display_name) AS doctor_name,
             sv.name_en AS service_name, r.code AS room_code,
             ap.fee_centimes_snapshot, ap.ticket_number, ap.revision
           FROM appointments ap
           JOIN shifts sh ON sh.id = ap.shift_id AND sh.clinic_id = ap.clinic_id
           JOIN rooms r ON r.id = sh.room_id AND r.clinic_id = ap.clinic_id
           JOIN services sv ON sv.id = ap.service_id AND sv.clinic_id = ap.clinic_id
           JOIN affiliations a ON a.id = sh.affiliation_id AND a.clinic_id = ap.clinic_id
           JOIN practitioners p ON p.id = a.practitioner_id
           JOIN clinics c ON c.id = ap.clinic_id
           ORDER BY ap.starts_at DESC`,
        );

        return res.rows.map((r) => ({
          id: r.id,
          status: r.status,
          start: new Date(r.starts_at).toISOString(),
          end: new Date(r.ends_at).toISOString(),
          timeZone: r.time_zone,
          clinicName: r.clinic_name,
          doctorName: r.doctor_name,
          serviceName: r.service_name,
          room: r.room_code,
          feeCentimes: Number(r.fee_centimes_snapshot),
          ticketNumber: r.ticket_number,
          revision: Number(r.revision),
        }));
      },
    );
  }

  async getMyBooking(
    session: AuthSession,
    bookingId: string,
  ): Promise<BookingResponse> {
    const list = await this.listMyBookings(session);
    const found = list.find((b) => b.id === bookingId);
    if (!found) {
      throw new ApiException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
    }
    return found;
  }

  async cancelBooking(
    session: AuthSession,
    bookingId: string,
    input: CancelBookingInput,
    idemKey?: string,
  ): Promise<BookingResponse> {
    const now = this.db.clock.now();
    const route = `POST /api/v1/me/bookings/${bookingId}/cancel`;
    const payloadDigest = this.auth.digestPayload(input);

    // Find clinicId for owned booking (RLS enforces ownership)
    const owned = await this.db.withTx(
      { roleContext: 'patient', userId: session.userId },
      async (client) => {
        if (idemKey) {
          const k = await client.query<{
            payload_digest: string;
            response_body: BookingResponse;
          }>(
            `SELECT payload_digest, response_body
             FROM request_keys
             WHERE actor_user_id = $1 AND route = $2 AND idem_key = $3`,
            [session.userId, route, idemKey],
          );
          if (k.rows[0]) {
            if (k.rows[0].payload_digest !== payloadDigest) {
              throw new ApiException(
                HttpStatus.CONFLICT,
                ERROR_CODES.IDEMPOTENCY_CONFLICT,
              );
            }
            return { replay: k.rows[0].response_body };
          }
        }
        const res = await client.query<{ clinic_id: string }>(
          `SELECT clinic_id FROM appointments WHERE id = $1`,
          [bookingId],
        );
        return { replay: null, clinicId: res.rows[0]?.clinic_id ?? null };
      },
    );

    if (owned.replay) return owned.replay;
    if (!owned.clinicId) {
      throw new ApiException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
    }

    return this.db.withTx(
      {
        roleContext: 'patient',
        userId: session.userId,
        clinicId: owned.clinicId,
      },
      async (client) => {
        const res = await client.query<{
          id: string;
          clinic_id: string;
          status: string;
          starts_at: Date;
          ends_at: Date;
          time_zone: string;
          clinic_name: string;
          doctor_name: string;
          service_name: string;
          room_code: string;
          fee_centimes_snapshot: number;
          ticket_number: string;
          revision: number;
        }>(
          `SELECT
             ap.id, ap.clinic_id, ap.status, ap.starts_at, ap.ends_at, sh.time_zone,
             c.name AS clinic_name, coalesce(a.public_name,p.display_name) AS doctor_name,
             sv.name_en AS service_name, r.code AS room_code,
             ap.fee_centimes_snapshot, ap.ticket_number, ap.revision
           FROM appointments ap
           JOIN shifts sh ON sh.id = ap.shift_id AND sh.clinic_id = ap.clinic_id
           JOIN rooms r ON r.id = sh.room_id AND r.clinic_id = ap.clinic_id
           JOIN services sv ON sv.id = ap.service_id AND sv.clinic_id = ap.clinic_id
           JOIN affiliations a ON a.id = sh.affiliation_id AND a.clinic_id = ap.clinic_id
           JOIN practitioners p ON p.id = a.practitioner_id
           JOIN clinics c ON c.id = ap.clinic_id
           WHERE ap.id = $1
           FOR UPDATE OF ap`,
          [bookingId],
        );

        const appt = res.rows[0];
        if (!appt) {
          throw new ApiException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
        }
        if (appt.status === 'canceled') {
          throw new ApiException(
            HttpStatus.CONFLICT,
            ERROR_CODES.ALREADY_CANCELED,
            'Appointment is already canceled',
          );
        }
        if (appt.status !== 'confirmed') {
          throw new ApiException(
            HttpStatus.CONFLICT,
            ERROR_CODES.CANNOT_CANCEL_STARTED,
            'Only confirmed appointments can be canceled',
          );
        }
        if (new Date(appt.starts_at).getTime() <= now.getTime()) {
          throw new ApiException(
            HttpStatus.CONFLICT,
            ERROR_CODES.CANNOT_CANCEL_STARTED,
            'Appointment has already started',
          );
        }
        if (appt.revision !== input.revision) {
          throw new ApiException(
            HttpStatus.CONFLICT,
            ERROR_CODES.REVISION_CONFLICT,
            'Booking revision mismatch',
          );
        }

        const newRevision = appt.revision + 1;
        await client.query(
          `UPDATE appointments
           SET status = 'canceled', revision = $2, canceled_at = $3, cancel_reason = $4
           WHERE id = $1 AND clinic_id = $5`,
          [
            bookingId,
            newRevision,
            now.toISOString(),
            input.reason ?? null,
            appt.clinic_id,
          ],
        );

        // Release practitioner & room reservations atomically
        await client.query(
          `UPDATE reservations
           SET active = false
           WHERE clinic_id = $1 AND appointment_id = $2 AND active = true`,
          [appt.clinic_id, bookingId],
        );
        await client.query(
          'SELECT advance_wait(slot_id,$2) FROM appointments WHERE id=$1',
          [bookingId, now],
        );

        await client.query(
          `INSERT INTO audit_events (id, actor_user_id, clinic_id, object_type, object_id, action, reason_code, metadata)
           VALUES ($1, $2, $3, 'appointment', $4, 'booking.canceled', 'PATIENT_CANCEL', '{}'::jsonb)`,
          [crypto.randomUUID(), session.userId, appt.clinic_id, bookingId],
        );

        await client.query(
          `INSERT INTO outbox_events (id, clinic_id, event_type, event_version, payload)
           VALUES ($1, $2, 'booking.changed', 1, $3::jsonb)`,
          [
            crypto.randomUUID(),
            appt.clinic_id,
            JSON.stringify({
              bookingId,
              clinicId: appt.clinic_id,
              status: 'canceled',
              revision: newRevision,
              occurredAt: now.toISOString(),
            }),
          ],
        );

        const body: BookingResponse = {
          id: appt.id,
          status: 'canceled',
          start: new Date(appt.starts_at).toISOString(),
          end: new Date(appt.ends_at).toISOString(),
          timeZone: appt.time_zone,
          clinicName: appt.clinic_name,
          doctorName: appt.doctor_name,
          serviceName: appt.service_name,
          room: appt.room_code,
          feeCentimes: Number(appt.fee_centimes_snapshot),
          ticketNumber: appt.ticket_number,
          revision: newRevision,
        };

        if (idemKey) {
          await client.query(
            `INSERT INTO request_keys (id, actor_user_id, route, idem_key, payload_digest, response_status, response_body)
             VALUES ($1, $2, $3, $4, $5, 200, $6::jsonb)`,
            [
              crypto.randomUUID(),
              session.userId,
              route,
              idemKey,
              payloadDigest,
              JSON.stringify(body),
            ],
          );
        }

        return body;
      },
    );
  }

  private async findAlternatives(
    client: pg.PoolClient,
    clinicId: string,
    affiliationId: string,
    localDate: string,
    nowIso: string,
  ) {
    const res = await client.query<{
      slot_id: string;
      starts_at: Date;
      ends_at: Date;
      price_centimes: number;
    }>(
      `SELECT s.id AS slot_id, s.starts_at, s.ends_at, sv.price_centimes
       FROM slots s
       JOIN shifts sh ON sh.id = s.shift_id AND sh.clinic_id = s.clinic_id
       JOIN services sv ON sv.clinic_id = s.clinic_id AND sv.affiliation_id = sh.affiliation_id AND sv.published = true
       WHERE s.clinic_id = $1
         AND sh.affiliation_id = $2
         AND sh.local_date = $3::date
         AND fn_is_slot_bookable(s.id, $4::timestamptz)
       ORDER BY s.starts_at ASC
       LIMIT 5`,
      [clinicId, affiliationId, localDate, nowIso],
    );

    return res.rows.map((r) => ({
      slotId: r.slot_id,
      startsAt: new Date(r.starts_at).toISOString(),
      endsAt: new Date(r.ends_at).toISOString(),
      feeCentimes: Number(r.price_centimes),
    }));
  }
}
