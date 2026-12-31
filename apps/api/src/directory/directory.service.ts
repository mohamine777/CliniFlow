import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  WILAYAS,
  findWilaya,
  type DirectoryItem,
  type DirectoryQuery,
  type PublicSlot,
} from '@cliniflow/contracts';
import { DbService } from '../db/db.service.js';
import { ApiException } from '../common/api-error.js';

@Injectable()
export class DirectoryService {
  constructor(private readonly db: DbService) {}

  async search(query: DirectoryQuery): Promise<{
    items: DirectoryItem[];
    nextCursor: string | null;
    filters: {
      wilayas: string[];
      specialties: Array<{
        code: string;
        labelAr: string;
        labelFr: string;
        labelEn: string;
      }>;
    };
  }> {
    const nowIso = this.db.clock.now().toISOString();
    const limit = query.limit ?? 20;

    return this.db.withTx({ roleContext: 'public' }, async (client) => {
      const filtersRes = await client.query<{ wilaya: string }>(
        `SELECT DISTINCT wilaya FROM clinics WHERE publication_status = 'published' ORDER BY wilaya`,
      );
      const specRes = await client.query<{
        code: string;
        label_ar: string;
        label_fr: string;
        label_en: string;
      }>(
        `SELECT code, label_ar, label_fr, label_en FROM specialties ORDER BY code`,
      );

      const params: unknown[] = [nowIso];
      const clauses: string[] = [
        `c.publication_status = 'published'`,
        `a.published = true`,
      ];

      if (query.wilaya) {
        const target = findWilaya(query.wilaya);
        // Match legacy spellings without changing existing clinic addresses.
        const variants = filtersRes.rows.filter((row) =>
          target
            ? findWilaya(row.wilaya) === target
            : row.wilaya.toLowerCase() === query.wilaya?.toLowerCase(),
        );
        params.push(variants.map((row) => row.wilaya));
        clauses.push(`c.wilaya = ANY($${params.length}::text[])`);
      }
      if (query.commune) {
        params.push(query.commune);
        clauses.push(`LOWER(c.commune) = LOWER($${params.length})`);
      }
      if (query.specialty) {
        params.push(query.specialty);
        clauses.push(`LOWER(a.specialty_code) = LOWER($${params.length})`);
      }
      if (query.language) {
        params.push(query.language);
        clauses.push(`$${params.length} = ANY(p.languages)`);
      }

      let dateFilterSql = '';
      if (query.date) {
        params.push(query.date);
        dateFilterSql = `AND sh.local_date = $${params.length}::date`;
      }

      const sql = `
        SELECT
          a.id AS affiliation_id,
          c.id AS clinic_id,
          c.slug AS clinic_slug,
          c.name AS clinic_name,
          c.wilaya,
          c.commune,
          c.address,
          c.time_zone,
          p.id AS practitioner_id,
          coalesce(a.public_name,p.display_name) AS doctor_name,
          a.specialty_code,
          sp.label_ar,
          sp.label_fr,
          sp.label_en,
          p.languages,
          a.appointment_modes,
          COALESCE((
            SELECT MIN(sv.price_centimes)
            FROM services sv
            WHERE sv.clinic_id = c.id
              AND sv.affiliation_id = a.id
              AND sv.published = true
          ), 0) AS min_fee_centimes,
          (
            SELECT MIN(s.starts_at)
            FROM slots s
            JOIN shifts sh ON sh.id = s.shift_id AND sh.clinic_id = s.clinic_id
            WHERE sh.affiliation_id = a.id
              AND s.clinic_id = c.id
              ${dateFilterSql}
              AND fn_is_slot_bookable(s.id, $1::timestamptz)
          ) AS next_available_at,
          (
            SELECT COUNT(*)::int
            FROM slots s
            JOIN shifts sh ON sh.id = s.shift_id AND sh.clinic_id = s.clinic_id
            WHERE sh.affiliation_id = a.id
              AND s.clinic_id = c.id
              ${dateFilterSql}
              AND fn_is_slot_bookable(s.id, $1::timestamptz)
          ) AS available_count,
          (
            SELECT r.code
            FROM shifts sh
            JOIN rooms r ON r.id = sh.room_id AND r.clinic_id = sh.clinic_id
            WHERE sh.affiliation_id = a.id
              AND sh.clinic_id = c.id
              ${dateFilterSql}
            ORDER BY sh.starts_at ASC
            LIMIT 1
          ) AS default_room
        FROM affiliations a
        JOIN clinics c ON c.id = a.clinic_id
        JOIN practitioners p ON p.id = a.practitioner_id
        JOIN specialties sp ON sp.code = a.specialty_code
        WHERE ${clauses.join(' AND ')}
        ORDER BY next_available_at ASC NULLS LAST, a.id ASC
        LIMIT ${limit}
      `;

      const res = await client.query<{
        affiliation_id: string;
        clinic_id: string;
        clinic_slug: string;
        clinic_name: string;
        wilaya: string;
        commune: string;
        address: string;
        time_zone: string;
        practitioner_id: string;
        doctor_name: string;
        specialty_code: string;
        label_ar: string;
        label_fr: string;
        label_en: string;
        languages: string[];
        appointment_modes: string[];
        min_fee_centimes: number;
        next_available_at: Date | null;
        available_count: number;
        default_room: string | null;
      }>(sql, params);

      const items: DirectoryItem[] = res.rows.map((r) => ({
        affiliationId: r.affiliation_id,
        clinicId: r.clinic_id,
        clinicSlug: r.clinic_slug,
        clinicName: r.clinic_name,
        wilaya: r.wilaya,
        commune: r.commune,
        address: r.address,
        timeZone: r.time_zone,
        practitionerId: r.practitioner_id,
        doctorName: r.doctor_name,
        specialtyCode: r.specialty_code,
        specialtyLabels: {
          ar: r.label_ar,
          fr: r.label_fr,
          en: r.label_en,
        },
        languages: r.languages,
        appointmentModes: r.appointment_modes,
        minFeeCentimes: Number(r.min_fee_centimes),
        nextAvailableAt: r.next_available_at
          ? new Date(r.next_available_at).toISOString()
          : null,
        availableCount: Number(r.available_count),
        defaultRoom: r.default_room,
      }));

      return {
        items,
        nextCursor: null,
        filters: {
          wilayas: WILAYAS.map((w) => w.name),
          specialties: specRes.rows.map((s) => ({
            code: s.code,
            labelAr: s.label_ar,
            labelFr: s.label_fr,
            labelEn: s.label_en,
          })),
        },
      };
    });
  }

  async getAffiliationSlots(
    affiliationId: string,
    date?: string,
  ): Promise<{
    affiliation: DirectoryItem;
    availableDates: string[];
    slots: PublicSlot[];
  }> {
    const nowIso = this.db.clock.now().toISOString();

    return this.db.withTx({ roleContext: 'public' }, async (client) => {
      const affRes = await client.query<{
        affiliation_id: string;
        clinic_id: string;
        clinic_slug: string;
        clinic_name: string;
        wilaya: string;
        commune: string;
        address: string;
        time_zone: string;
        practitioner_id: string;
        doctor_name: string;
        specialty_code: string;
        label_ar: string;
        label_fr: string;
        label_en: string;
        languages: string[];
        appointment_modes: string[];
        min_fee_centimes: number;
      }>(
        `SELECT
          a.id AS affiliation_id,
          c.id AS clinic_id,
          c.slug AS clinic_slug,
          c.name AS clinic_name,
          c.wilaya,
          c.commune,
          c.address,
          c.time_zone,
          p.id AS practitioner_id,
          coalesce(a.public_name,p.display_name) AS doctor_name,
          a.specialty_code,
          sp.label_ar,
          sp.label_fr,
          sp.label_en,
          p.languages,
          a.appointment_modes,
          COALESCE((
            SELECT MIN(sv.price_centimes)
            FROM services sv
            WHERE sv.clinic_id = c.id AND sv.affiliation_id = a.id AND sv.published = true
          ), 0) AS min_fee_centimes
        FROM affiliations a
        JOIN clinics c ON c.id = a.clinic_id
        JOIN practitioners p ON p.id = a.practitioner_id
        JOIN specialties sp ON sp.code = a.specialty_code
        WHERE a.id = $1
          AND a.published = true
          AND c.publication_status = 'published'`,
        [affiliationId],
      );

      const aff = affRes.rows[0];
      if (!aff) {
        throw new ApiException(
          HttpStatus.NOT_FOUND,
          ERROR_CODES.NOT_FOUND,
          'Published affiliation not found',
        );
      }

      const datesRes = await client.query<{ local_date: string }>(
        `SELECT DISTINCT sh.local_date::text AS local_date
         FROM shifts sh
         WHERE sh.clinic_id = $1 AND sh.affiliation_id = $2 AND NOT sh.closed AND sh.ends_at>$3
         ORDER BY local_date ASC`,
        [aff.clinic_id, aff.affiliation_id, nowIso],
      );

      const params: unknown[] = [aff.clinic_id, aff.affiliation_id, nowIso];
      let dateClause = '';
      if (date) {
        params.push(date);
        dateClause = `AND sh.local_date = $${params.length}::date`;
      }

      const slotsRes = await client.query<{
        slot_id: string;
        starts_at: Date;
        ends_at: Date;
        local_date: string;
        time_zone: string;
        service_id: string;
        service_name: string;
        price_centimes: number;
        duration_min: number;
        room_code: string;
      }>(
        `SELECT
          s.id AS slot_id,
          s.starts_at,
          s.ends_at,
          sh.local_date::text AS local_date,
          sh.time_zone,
          sv.id AS service_id,
          sv.name_en AS service_name,
          sv.price_centimes,
          sv.duration_min,
          r.code AS room_code
        FROM slots s
        JOIN shifts sh ON sh.id = s.shift_id AND sh.clinic_id = s.clinic_id
        JOIN rooms r ON r.id = sh.room_id AND r.clinic_id = sh.clinic_id
        JOIN services sv ON sv.clinic_id = s.clinic_id AND sv.affiliation_id = sh.affiliation_id AND sv.published = true
        WHERE s.clinic_id = $1
          AND sh.affiliation_id = $2
          ${dateClause}
          AND fn_is_slot_bookable(s.id, $3::timestamptz)
        ORDER BY s.starts_at ASC`,
        params,
      );

      const slots: PublicSlot[] = slotsRes.rows.map((r) => ({
        slotId: r.slot_id,
        startsAt: new Date(r.starts_at).toISOString(),
        endsAt: new Date(r.ends_at).toISOString(),
        localDate: r.local_date,
        timeZone: r.time_zone,
        serviceId: r.service_id,
        serviceName: r.service_name,
        feeCentimes: Number(r.price_centimes),
        durationMinutes: Number(r.duration_min),
        room: r.room_code,
      }));

      return {
        affiliation: {
          affiliationId: aff.affiliation_id,
          clinicId: aff.clinic_id,
          clinicSlug: aff.clinic_slug,
          clinicName: aff.clinic_name,
          wilaya: aff.wilaya,
          commune: aff.commune,
          address: aff.address,
          timeZone: aff.time_zone,
          practitionerId: aff.practitioner_id,
          doctorName: aff.doctor_name,
          specialtyCode: aff.specialty_code,
          specialtyLabels: {
            ar: aff.label_ar,
            fr: aff.label_fr,
            en: aff.label_en,
          },
          languages: aff.languages,
          appointmentModes: aff.appointment_modes,
          minFeeCentimes: Number(aff.min_fee_centimes),
          nextAvailableAt: slots[0]?.startsAt ?? null,
          availableCount: slots.length,
          defaultRoom: slots[0]?.room ?? null,
        },
        availableDates: datesRes.rows.map((d) => d.local_date),
        slots,
      };
    });
  }
}
