# PostgreSQL implementation blueprint
Use UUID primary keys, timestamptz for instants, local date plus IANA zone for sessions, integer centimes for DZD. Give scoped parents UNIQUE(clinic_id,id) and children composite foreign keys including clinic_id. Index all referencing keys. Archive referenced entities instead of cascading deletes.

## Core relations
|Table|Important fields and rules|
|---|---|
|users, credentials, sessions|verified identifiers, credential hash, status, expiration, revocation. Unique verified login identifier, not contact phone.|
|clinics, rooms|slug unique, publication status, zone, wilaya, commune, address, logo. Room code unique per clinic.|
|memberships, membership_roles|clinic_id, user_id, status, roles. One membership per clinic/user, multiple roles. Platform operators separate.|
|invitations|clinic_id, intended role, target, digest, expires_at, consumed_at, issuer. Consume atomically.|
|patients, patient_links|clinic_id, local record number, name, contact, birth date if needed. Link to verified user and scope, verified_by, revoked_at. One active self link per file.|
|practitioners, specialties, affiliations|Global practitioner per doctor user, localized specialty catalog, clinic-specific approved listing and specialty joins.|
|services|clinic_id, affiliation_id, name, duration_min, price_centimes, published.|
|shift_rules, exceptions, shifts|weekday and local intervals, breaks, exceptions, dated start/end, cap, reserved count, mode and version. Check end > start and 0 ≤ reserved ≤ cap.|
|slots|clinic_id, shift_id, starts_at, ends_at, channel, blocked. Unique shift/start. MVP one duration per shift.|
|appointments|clinic_id, patient_id, slot_id, service_id, source, status, booked_by, arrived_at, revision, fee snapshot.|
|tickets|clinic_id, appointment_id, local_date, display_no, token_digest, expiry, redeemed_at, revoked_at. Unique active ticket per visit and display number per clinic/day.|
|queue_entries, doctor_states|appointment_id unique, priority, reason, eligible_at, called_at, room_id, sequence. Doctor state by affiliation.|
|resources, reservations|Global opaque resource ID per practitioner, room or equipment. UTC interval, kind, active flag, private owner reference.|
|encounters, note_versions, documents|Visit, care team grants, author, version, release status, private object key. Append amendments.|
|surgeries, surgery_team|Patient, surgeon, status, procedure plan, preparation and recovery windows, assigned team.|
|invoices, invoice_lines, payments|Unique clinic/series/number, visit, immutable line amounts, payment method, amount, reversal reference, idempotency key.|
|audit_events, outbox, request_keys|Actor, tenant, object, action, time, reason code, event version, delivery state. No free text medical content in technical logs.|

## Concurrency contracts
- Lock shift then slot in the booking transaction. Recalculate capacity and eligibility under lock. Count all consumed seats except cancellations and successfully moved visits. Use a partial unique index on (clinic_id,slot_id) for non-released visits. Disallow duplicate non-released patient/shift in MVP. Return 409 on collision.
- Lock multiple shifts and resources in deterministic ID order. Use btree_gist and an exclusion constraint on resource_id WITH = and tstzrange(start_at,end_at,'[)') WITH && for active allocations. Reserve actual visits and surgery blocks, not both shift templates and visits. A private scheduling function returns only conflict/no conflict across clinics.
- Redeem by conditional update inside the same transaction as arrival. Print the opaque QR at issue. Store only its digest. For later download rotate the token on explicit reissue, revoke old copies and keep the display number. Allocate numbers with a locked daily counter, never COUNT+1.
- Serialize calls per doctor. Permit at most one called or consulting visit per affiliation. Concurrent retries replay the original response for the same actor, key, route and payload. Do not persist raw ticket secrets in replay data.
- Scope database access by transaction-local principal and tenant with deny-by-default row policies. App role must not own tables or bypass RLS. Test connection pool reuse across tenants. Use limited projections for cross-tenant directory and patient access.

## Security follow-up (0015 / 0016)
- `login_throttle`: keyed SHA-256 digest primary key, scope (account/source), window_start, hits; expiry index; forced RLS with access restricted to auth context. No raw IP, login identifier, or password stored. Clean up expired rows during password login. The count is charged atomically and committed even when login is rejected.
- `remove_clinic_doctor`: validated clinic administrator and doctor-only single-clinic identity, locking credential/membership/resource/shift rows before retirement. Remove personal login and professional profile, invalidate sessions and challenges, detach practitioner identity, retire services and schedule resources, archive audit actor id. Preserve existing medical, billing and visit history. Existing conflicting user references and unresolved future obligations fail closed; no data is cascaded indiscriminately.
