# CliniFlow • Implementation Progress

## Status
- **Completed:** M0 (Local foundation), M1 (Marketplace), M2 (Staff operations), M3 (Live clinic pilot), M4 (Billing), M5 (Clinical simulation) and M6 (Marketplace pilot)
- **Next milestone:** M7 readiness review. No deployment.
- **Data boundary:** Synthetic demo fixtures only (`demo.json`). No real patient data, no external paid APIs, no deployment.

## Tested Environment & Dependency Versions
- OS: Windows (PowerShell 5.1; use `npm.cmd` due to execution policy)
- Node.js: `v24.24.0`
- npm: `11.21.3` (registry reachable: `PONG 507ms`, SSL intact)
- PostgreSQL: `19` (isolated local cluster at `.local/pgdata` on `127.0.0.1:5439`)
- Key packages (locked in `package-lock.json`):
  - `@nestjs/core@11.2.16`
  - `next@15.5.31`
  - `react@19.3.1`
  - `tailwindcss@4.3.5`
  - `typescript@5.9.3`
  - `zod@3.25.76`
  - `pg@8.23.1`
  - `prisma@6.19.3`

## What Changed
- **Workspace & tooling:** root `package.json`, `package-lock.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.gitignore`, `.env.example`, `RUN.md`.
- **Infra:** `infra/docker-compose.yml` (Postgres 17 on `5433`), `infra/init-dbs.sql`, `infra/init-local-pg.ps1` and `infra/stop-local-pg.ps1` (isolated Postgres 19 cluster on `5439`).
- **`packages/contracts`:** strict Zod DTOs (rejecting unrecognized fields), error codes, event schemas, complete AR/FR/EN translation dictionaries (`DESIGN_SYSTEM.md` keys included), DZD formatter, and unit tests.
- **`packages/db`:**
  - `prisma/schema.prisma` declarative blueprint.
  - Raw SQL migrations:
    - `0001_init.sql`: `btree_gist`, composite FKs (`UNIQUE(clinic_id, id)`), partial unique indexes for active slot & patient/shift, global `resources` + `reservations` exclusion constraint, `daily_counters`, `audit_events`, `outbox_events`, `request_keys`.
    - `0002_rls.sql`: non-owner `cliniflow_app` (`NOBYPASSRLS`) role, `FORCE ROW LEVEL SECURITY` on tenant-private tables, deny-by-default policies, `SECURITY DEFINER` `fn_has_resource_conflict` & `fn_is_slot_bookable`.
    - `0003_booking_locks.sql`: scoped `FOR UPDATE` locking policies on `shifts`/`slots` for `booking` context + privacy-safe occupancy helpers (`fn_slot_is_occupied`, `fn_shift_occupied_count`).
    - `0004_patient_cancel_rls.sql`: scoped reservation release (`active = false`) policy for verified patient owner cancellation.
  - Deterministic synthetic seed (`seed.ts`), deterministic UUID map (`demo-ids.ts`), scrypt password & SHA-256 token digest helpers (`password.ts`), controllable test clock (`clock.ts`, ignored in production), safety-guarded `_test` DB reset (`reset-test-db.ts`).
- **`apps/api`:** NestJS 11 modular API (`health`, `auth`, `directory`, `bookings`, `clinics`), `DbService` transaction-local `set_config(..., true)` RLS wrapper, HttpOnly cookie sessions, CSRF header verification, global `{ code, requestId }` error filter, transactional booking with deterministic locks + atomic `daily_counters` (`C-024`) + idempotency replay + cross-clinic conflict check + cancellation release.
- **`apps/web`:** Next.js 15 App Router with `/ar` (RTL), `/fr` (LTR), `/en` (LTR), same-origin `/api/:path*` rewrite proxy, calm teal-on-white tokens from `DESIGN_SYSTEM.md`, URL-persisted directory filters, doctor/slot booking page, persistent My visits with cancellation, cookie sign-in, minimal clinic workspace overview.
- **`tests/e2e`:** Real PostgreSQL acceptance test suite (`acceptance.test.ts`) verifying T01–T06.

## Commands & Observed Outcomes
| Check | Command | Outcome |
|---|---|---|
| Registry check | `npm.cmd ping` | Passed (`PONG 507ms`) |
| Install | `npm.cmd install --no-audit --no-fund` | Passed (`added 340 packages`, `package-lock.json` written) |
| Lint | `npm.cmd run lint` | Passed (`0 errors, 0 warnings`) |
| Typecheck | `npm.cmd run typecheck` | Passed (all 5 workspaces) |
| Unit tests | `npm.cmd run test` | Passed (`6/6`: 4 contracts, 2 api) |
| Production build | `npm.cmd run build` | Passed (`contracts`, `db`, `api`, `web` compiled; Next.js build succeeded after transient Windows `EPERM` mkdir retry) |
| Migrations & seed | `npm.cmd run db:migrate`, `npm.cmd run db:seed` | Passed (`0001`–`0004` applied on PostgreSQL 19, `visitDay=2027-01-05`) |
| E2E / DB acceptance | `npm.cmd run test:e2e` | Passed (`6/6`: **T01, T02, T03, T04, T05, T06**) |
| Live SSR + proxy (T15) | Live `api` + `next start` probe | Passed: `/ar` (`dir="rtl"`), `/fr` (`dir="ltr"`), `/en` (`dir="ltr"`), `/ar/login`, `/ar/visits`, `/ar/admin`, `/ar/affiliations/...`, `/api/v1/health` (`cliniflow_app`), `/api/v1/directory?...` (`250000`) all HTTP 200 |

### Issues Found & Fixed During Implementation
1. `parseOrThrow` in `apps/api/src/common/validate.ts` needed `ZodType<T, ZodTypeDef, unknown>` for schemas with `.default()`.
2. `seed.ts` `patient_links` query had an unused parameter index; fixed to `$1..$7`.
3. `eslint.config.mjs` disabled `@typescript-eslint/consistent-type-imports` so NestJS DI class imports remain runtime values.
4. Real-PostgreSQL RLS testing caught three genuine policy gaps:
   - `shifts`/`slots` needed scoped `FOR UPDATE` policies for `booking` locking (`0003_booking_locks.sql`).
   - Occupancy checks inside `booking` context needed `SECURITY DEFINER` count helpers (`fn_slot_is_occupied`, `fn_shift_occupied_count`) to see total seat count without exposing other patients' rows.
   - `reservations` needed `reservations_patient_release` (`0004_patient_cancel_rls.sql`) so a patient can release only their own booking's reservations on cancellation.

## Known Gaps (Honest Scope)
- **Docker Compose execution:** Docker Desktop daemon was not running locally during this session, so `infra/docker-compose.yml` was authored but **not executed**; an isolated local PostgreSQL 19 cluster (`infra/init-local-pg.ps1`, port `5439`) was used instead for all live DB migrations and tests.
- **Prisma `allowScripts` / client generation:** npm 11 warned about install scripts for `prisma` / `@prisma/client` / `@prisma/engines`; `prisma generate` was not run because runtime queries use `pg` directly with transaction-local `set_config` RLS scoping. `prisma/schema.prisma` is kept in sync as the declarative model.
- **What a user can click right now:** Filter published clinics by wilaya/specialty/date (`/ar`, `/fr`, `/en`), view doctor profile and available slots, sign in, confirm a booking (gets `C-024`), see it in My visits, cancel it and watch the slot reopen, and view clinic-scoped workspace overview (`/ar/admin`).
- **Still unavailable (M2+):** Staff invitations/suspension, walk-in reception registration, patient activation codes, schedule editor UI, QR ticket issuance/scanner, waiting queue, doctor call controls, TV display, billing/invoices/printing, clinical notes, surgeries.

## How to Resume (Next Task: M2)
1. Start isolated PostgreSQL: `powershell -ExecutionPolicy Bypass -File .\infra\init-local-pg.ps1`
2. Run earlier suites first: `npm.cmd run test` and `npm.cmd run test:e2e`.
3. Begin **M2 • Staff operations** from `TASKS.md` (admin invites & suspension, receptionist file search, walk-in booking, patient activation codes, schedule editor with breaks/exceptions/capacity, QR + paper ticket and scanner with manual fallback, tests **T07–T09**).

## UI refresh • design/cliniflow-studio
- Updated header, directory, login, appointment picker, confirmation, tickets and clinic overview. Bundled fonts, inline coastal illustration, SVG mark and Lucide icons. Preserved API and database contracts. M2 has not started.
- Fresh Linux workspace: npm ci --no-audit --no-fund, npm run build, npm run lint, npm run typecheck, npm test (6 passed), npm run test:e2e (6 passed on isolated PostgreSQL 19 with synthetic data).
- T15: Playwright + headless Chromium against the Next.js production build and local Nest API. At 360 and 1280 px in AR, FR and EN, logged in, selected Tissemsilt/cardiology, used Tab/Enter for search, time selection, booking, receipt navigation and cancellation, then checked the admin summary. Captured full-page screenshots and checked horizontal overflow. Also checked empty results and reset at 768 px in English. No physical devices, Safari or screen readers tested.
- Recheck with a clean development database: sign in as patientOne, filter by Tissemsilt and cardiology, book 10:30, then cancel in My visits. Confirm canceled visits no longer show arrival instructions. Use adminA for clinic metrics. Never use real patient data.
- Local upgrade: stop the development web/API processes before npm ci, leave the existing database in place and follow RUN.md. No migration change or reseed required for this branch.

## Blue interface • design/cliniflow-blue
- Public homepage uses a cobalt banner and compact availability rows. Submitting the search (even without filters) opens the directory card layout. The back link restores submitted filters. The patient area uses ticket cards.
- Booking groups slots by local day and time of day with a separate confirmation summary. On desktop, booking and clinic views use a navy side rail. Phone layouts use top navigation.
- Clinic overview includes up to eight upcoming confirmed appointments. The doctor-only role sees their own agenda. Administrators and reception see the active clinic agenda. Aggregate counts remain clinic-wide. The new response includes start time, practitioner and room only. No change to schema or RLS. No patient check-in, payments, or staff editing added.
- Verification: npm run lint, npm run typecheck, npm test (6), npm run test:e2e (7) with isolated PostgreSQL and synthetic fixtures. Browser flow in Chromium at 360 and 1280 pixels for Arabic, French and English: login, filter, select time, confirm, view, cancel and sign out. Checked receptionA, adminA and doctorD1, including clinic switching. No physical devices tested.
- Run locally per RUN.md after npm ci. Restart both web and API together. No new environment keys or migration needed. M2 remains separate.


## M2 — clinic operations on the blue branch

- Stop the two Node servers and keep local PostgreSQL running. From the repository root run `npm.cmd ci`, `npm.cmd run build`, `npm.cmd run db:migrate`, then `npm.cmd run dev`. Migration 0005 adds invitations, pass digests, arrivals and closed shifts. Keep the existing .env and data. No reseed required.
- Use /ar/admin, /fr/admin or /en/admin. adminA can invite doctors or secretaries, revoke invitations and suspend or restore membership. Hand off the private 24-hour activation code directly. New users choose their own identifier and password under the login form. No mail service.
- doctorD2 can schedule a future session for 1–12 weeks, set appointment length, a break, capacity and a walk-in quota. Change or close an individual unbooked occurrence. The editor uses Algeria time and supports one break per occurrence.
- receptionA can search, register without login, book, print or enable later activation after verification. Generate QR explicitly from a confirmed booking. Reissuing invalidates the earlier code. The reception photo picker decodes locally, with a verified manual alternative. Use the clinic day shown by the fixture clock. Only the arrival state is implemented. Live queue controls and TV belong to M3.
- Tested with Node 24.24.0, npm 11.21.3, isolated PostgreSQL 19, qrcode.react 4.2.0 and jsqr 1.4.0. npm run lint, npm run typecheck, npm test (6), npm run build and npm run test:e2e (10) passed. T07–09 include suspension, expiry, schedule repetition/replacement, reserved slots and concurrent redemption.
- Chromium production build with synthetic accounts: Arabic doctor schedule at 360px, French walk-in booking and image-based QR admission, English admin invitation and activation, then Arabic secretary sign-in. No physical camera or paper printer tested. Pilot only. Review before M3.

## M3 — live clinic pilot
- Apply 0006_live_queue.sql using npm run db:migrate after building. See RUN.md section 9. No new dependencies. Synthetic data only.
- Added staff and patient queue views, audited physician decisions, duty states, one active claim per practitioner across clinics, restricted display snapshots and explicit recall. A 12-hour display code is held in the TV tab. Pairing and revocation are admin-only.
- Passed npm run typecheck, npm run lint, npm test (6), npm run build and npm run test:e2e (12 including nested T10/T11 on PostgreSQL 19). Next build reports the existing ESLint plugin discovery warning. T10/T11 continue T09 to exercise the same arrival.
- Headless Chromium against the production web build: C-022 and C-024, reception arrival, patient priority request and doctor approval on C-024, 360px French doctor controls, English admin pairing, Arabic TV, offline blanking, silent recovery, explicit recall, consultation start/end and revocation. Instrumented speech synthesis verified utterance text and count. Physical audio and external TV hardware untested.
- Pilot limitations: authenticated polling instead of socket transport, so very short calls between polls may be missed. One active pairing key per clinic. Browser speech depends on available voices. Doctor must resolve any active call before moving clinics. No automatic triage or billing. Review on the target devices before moving to M4.

## M4 — cash desk and daily reconciliation
- Migration 0007_billing.sql adds clinic-scoped, append-only invoices, service lines and payments. Apply with npm run db:migrate after build. RUN.md section 10 includes the walkthrough. No new dependencies or secrets.
- Appointment-level price snapshot, unique invoice per completed visit, partial receipts and full linked corrections. Admin-only discount, reversal and reporting. Reception can issue, collect and reprint. The report distinguishes issued value, gross receipts, reversals, net and cumulative end-of-day receivables.
- npm run lint, npm run typecheck, npm test (6), npm run build and npm run test:e2e (13 on isolated PostgreSQL 19) passed. Existing Next ESLint plugin warning remains. Nested T12 continues T09–T11, tests competing payments, replay and changed payloads, overpayment, cross-clinic access, reversal and reconciliation.
- Chromium production build: Arabic admin applied 100.25 DZD discount, French reception at 360px recorded 1000.50 and 1499.50 on a second invoice, English admin reversed 1499.50 and verified net 1000.50. Checked prior day and rendered PDF prints at A4 and 80 mm. A short report and three-entry receipt each fit one page. Physical printers untested.
- Pilot scope: one service per completed visit, full payment reversal only, manual recording of external transactions. No external charges, refunds, statutory tax logic or fiscal certification. Review with qualified local advisors before operational use. No deployment.

## M5 — clinic-scoped medical records and theatre simulation
- Apply migration 0008 after building. RUN.md section 11 documents the walkthrough. No new dependencies or environment keys. No real patient data or external integrations.
- The assigned practitioner on a consulting/completed visit is the care grant. Both API and PostgreSQL check the clinician. Private append-only notes, reviewed summaries and clinician-entered prescription drafts use versioned templates. Released snapshots are separately scoped to active self links. Review, withdrawal, chart access and procedure changes are audited without storing clinical text in the audit details.
- Scheduling reserves the surgeon, anesthesia unit, room and kit together. The database exclusion constraints cover preparation and cleanup. Cancellation releases all allocations. The directory and reception slot lists now account for occupied rooms.
- npm run lint, npm run typecheck, npm test (6), npm run build and npm run test:e2e (15 including T13 and T14) passed on isolated PostgreSQL 19. Next still warns about ESLint plugin discovery. Verified both upgrade on an existing synthetic database and fresh test creation.
- Chromium production web build: saved a note, issued a reviewed demo prescription, opened and printed it from the Arabic patient portal, scheduled and cancelled a theatre block, and checked the French doctor screen and Arabic patient screen at 360 px. PDF output contained the released text, without the private note or ticket list.
- Limitations: fixed v1 templates with cardiology, dental and general labels, one synthetic operating roster and one anesthesia team as a resource. No team delegation, medical advice, individual anesthesia credentials, external pharmacy connection, digital signatures, file uploads or real prescribing. Existing printed copies cannot be withdrawn. Obtain clinical and privacy review before considering actual use. No M6 work.

## M6 — marketplace pilot
- Apply migrations 0009 and 0010 after building. RUN.md section 12 documents the walkthrough. No new dependencies or credentials.
- Authenticated clinic applications and operator decisions provision a scoped admin and initial room. Added scheduling modes, atomic moves with history, opt-in ten-minute offers, in-app reminders, revocable schedule-only sharing, and admin metrics.
- npm run lint, npm run typecheck, npm test (6), npm run build and npm run test:e2e (17) passed with synthetic data and isolated PostgreSQL. T16 covers rollback, expiry and exclusive claims. Tests also covered family revocation, reminder opt-in, a denied operator analytics request and removal of existing membership access. Existing Next ESLint plugin discovery warning remains.
- Chromium production web build: an English patient moved 14:00 to 16:00. A second Arabic patient at 360px joined the original slot's list and claimed it. Verified in-app reminder, family invitation, acceptance and removal. French admin loaded the 30-day series and submitted a clinic application. Operator approved in English.
- Limitations: rescheduling within the same service, one offer per slot, periodic polling, in-app delivery only, no dependent identities or delegated edits. Hybrid walk-in suggestions are calculated in the desk UI and validated at booking. Pilot review required before any live use. No M7 deployment.

## Pre-M7 account review

Added patient signup, role routing, clinic doctor provisioning, activation rotation, profile editing and scoped archival. Apply 0011_accounts.sql with db:migrate before starting the updated app. Synthetic data only. Lint, typecheck, production build, 6 unit tests and 18 PostgreSQL integration tests passed. Headless Chromium checked login widths at 360px in AR/FR/EN, Arabic registration and patient login, desktop admin creation, doctor activation and login, profile editing and removal. No Windows device validation or production rollout. Public signup has no contact verification. Production rollout requires abuse controls and identity verification review.

## Algeria directory and clinic registration

Shared list of 69 wilayas (JORADP 40, 3 June 2026) with Arabic and Latin names, numeric lookup, a searchable responsive directory dialog and validated clinic application selection. Existing clinic data left unchanged. No migration or seed required for this change. A wilaya may have no published results.

Lint, typecheck, production build, 7 unit tests and 18 PostgreSQL tests passed. Chromium checked AR 360px, FR 1280px and EN 390px, all 69 choices, keyboard selection, numeric and bilingual lookup, and selection of 69. Synthetic Tissemsilt queries returned two results in each spelling.

## M7 • 2026-12-31

Preserved the existing interface. Updated the existing offline message in AR/FR/EN, blocked offline writes through apiFetch, rechecked the session after reconnect and added privacy headers. No new routes, schema changes, dependencies or seed changes.

Local synthetic verification passed with npm run lint, npm run typecheck, npm test (7), npm run build and npm run test:e2e (19). Tested the final web build again with npm run build -w @cliniflow/web. Headless Chromium on port 3010 through API 4010, PostgreSQL 5739. Open /ar/login, /fr/login or /en/login, disconnect, submit synthetic input, reconnect. Each banner appeared and cleared after session verification with zero POST requests queued or sent. Separate API test discarded a successful booking response then replayed the key and checked a single database row. Run node infra/rehearse-restore.mjs for the cold restore exercise. RELEASE.md records evidence, remaining gates and rollback. Standard local startup still uses RUN.md. No real patient data or deployment.
