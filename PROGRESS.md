# CliniFlow • Implementation Progress

## Private Windows staging handoff (0017 Emerald)
The production candidate is unchanged in application code and SQL. Added separate loopback-only Docker Compose staging config, generated local TLS/secrets, operator smoke helper and synthetic-only ephemeral OTP capture. Verified config statically, Node syntax, OpenSSL certificate/secret generation with repeat and malformed-input cases, and actual mock Nodemailer acceptance/refusal. Docker is not installed in this assistant environment; execution on the user’s Windows Docker Desktop is pending. Use infra/staging/README.md. No Cloudflare resource changed, no public deployment, no real patients.

## Current follow-up — 2027-01-01: production readiness (0017)
The Emerald 0016 security release is preserved. Production preparation includes fail-closed config, trusted proxy and secure session handling, safe logs and health probes, restricted SQL migration ledger, offline approved clinic provisioning, verified dependency remediation, production-only runtime, deployment/backup templates and a CI workflow candidate. No application UI source files changed. All work is local, using fresh disposable PostgreSQL and synthetic mail. Final fresh-cluster audit: 20/20 command groups PASS, zero failed/skipped; separate PROD-14 runtime smoke PASS, npm audit 0 recorded findings. Four French screenshots exactly match 0016. See `PRODUCTION-READINESS.md` and the final raw logs for verification, deployment guide, and blockers. **Next:** perform controlled private staging and recovery drill on an approved Docker host; do not publish or process real clinical data yet. The sections below are historical milestones, not current production status.

## Status
- **Completed:** M0 (Local foundation) and M1 (Marketplace)
- **Next milestone:** M2 (Staff operations) — stopped before M2 as instructed.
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
- **Visual browser audit for T15:** HTTP SSR, `dir="rtl"`/`dir="ltr"`, `<bdi>` usage, and translation key parity are verified; interactive keyboard-only mobile (360px) / desktop (1280px) visual screenshot checks in a live browser remain to be done interactively.
- **What a user can click right now:** Filter published clinics by wilaya/specialty/date (`/ar`, `/fr`, `/en`), view doctor profile and available slots, sign in, confirm a booking (gets `C-024`), see it in My visits, cancel it and watch the slot reopen, and view clinic-scoped workspace overview (`/ar/admin`).
- **Still unavailable (M2+):** Staff invitations/suspension, walk-in reception registration, patient activation codes, schedule editor UI, QR ticket issuance/scanner, waiting queue, doctor call controls, TV display, billing/invoices/printing, clinical notes, surgeries.

## How to Resume (Next Task: M2)
1. Start isolated PostgreSQL: `powershell -ExecutionPolicy Bypass -File .\infra\init-local-pg.ps1`
2. Run earlier suites first: `npm.cmd run test` and `npm.cmd run test:e2e`.
3. Begin **M2 • Staff operations** from `TASKS.md` (admin invites & suspension, receptionist file search, walk-in booking, patient activation codes, schedule editor with breaks/exceptions/capacity, QR + paper ticket and scanner with manual fallback, tests **T07–T09**).

## 2027-01-01 — Local 0014 reproducibility and security audit
See AUDIT-RUN.md for source snapshot/reproduction, SECURITY-AUDIT.md for current status and audit-logs/ for all command outputs. This is an isolated reconstructed source snapshot, not a remote push. All migrations through 0014 are included. The old password literal in 0002 was detected, removed from the archive, and the application role is provisioned from runtime configuration on first creation. Existing roles are not silently changed. The lint-only theme comment changes do not alter design or behavior. No new features added. Fresh PostgreSQL 19/SCRAM, Node 24.24.0, npm 11.21.3, Next.js 15.5.31. Full suite: 13/15 commands passed; two failures (login rate limiting, encoded path traversal redirect), no skipped commands in final run. Original first failed build/lint and skipped runtime tests are preserved. Doctor deletion stays Partial pending database and historical-data retention assertions. Do not promote to production; next work is to address the security failures and then verify doctor deletion. No patient information or secrets included.

## Emerald UI — 2027-01-01
- Separate local copy of the audited 0014 snapshot; no API logic, permission policies, migrations, lockfile, database data, or remote repository changed. All 15 SQL migrations retained byte-for-byte.
- Redesigned directory, booking, authentication (three cards), patient visits (two columns), and shared staff/TV/theme tokens. Restored all native operations, visit status counters in a collapsible section, 69-wilaya and 50-specialty filtering, AR RTL plus FR/EN, and dark/light mode.
- Doctor profile editor now has an explicit entry point. The real saved professional picture is loaded in public directory and booking cards; removal returns to initials. Doctor biography/qualifications remain editable.
- New tests: tests/audit/emerald-ui.py, tests/audit/emerald-auth-flow.py; full suite runner invokes both. Old browser test opens newly collapsed family form before the unchanged existing assertions.
- Environment: Node v24.24.0, npm 11.21.3, PostgreSQL 19.0, Next.js 15.5.31, Python 3.12.16 and Chromium 158.0.8127.0. Each run used a fresh loopback SCRAM cluster and a disposable *_test database. The first Emerald run's browser groups failed because the system Chromium launcher had no binary; after installing the local Chromium binary, all functional browser groups passed. The third run additionally validates QR, reschedule selection, all-language OTP and retained appointment statistics. Raw logs 04, 05 and 06 are included as evidence.
- Final `npm run audit:full`: 17 command groups, 15 PASS, 2 FAIL, 0 SKIPPED (exit 1). Production build, lint, typecheck, 9 unit tests, original T01–T06 (6/6), integration, schedule, reminder, 12 role-language browser checks, Emerald public photo/regression, three-language UI OTP signup/reset and targeted audit all passed. SEC-01 login throttle and SEC-04 encoded traversal remain known failures; SEC-02 and SEC-03/03b passed. Permanent doctor deletion remains Partial. See SECURITY-AUDIT.md.
- No live Gmail, real patient data, production deployment, physical QR scanner or real device audio is used/tested. Re-run using AUDIT-RUN.md and the new EMERALD-UI.md; next recommended task is the two security blockers and end-to-end permanent-doctor deletion verification.

## 2027-01-01 — إغلاق المشكلتين الأمنيتين + التحقق من حذف الطبيب (Emerald 0016)
- نفّذنا 0015 (تحديد محاولات الدخول في PostgreSQL) و0016 (حذف حساب الطبيب المؤهل وإيقاف ظهوره مع حفظ تاريخ العلاج والفواتير). رفضنا المسارات المشفّرة وغير المعتمدة في next. لم نغير CSS أو التخطيط أو زر الوضع الليلي/النهاري أو الصورة الشخصية.
- الاختبارات الجديدة: SEC-01a–d لتزامن الطلبات والبريد/الهاتف وIP وRLS؛ SEC-04: 17 حالة في Chromium؛ DEL-01a–e للصلاحيات، الجلسات، حساب الطبيب المشترك، المواعيد والجراحة والملفات الطبية. SEC-02 وSEC-03/03b أُعيد التحقق منهما.
- المحاولة الأولى فشلت في البناء وفحص الأنواع؛ تم إصلاح اختيار المسار الصارم دون تغيير بصري. النتيجة النهائية على قاعدة PostgreSQL 19 جديدة: 18/18 مجموعة ناجحة، صفر فشل وصفر تخطٍّ (exit 0). 9/9 وحدة، 6/6 قبول، 17/17 تحويل، 6/6 أمن API، 1/1 حذف الطبيب بعد التحقق الكامل. راجع audit-logs/07-security-first-suite.txt و08-security-targeted-suite.txt و09-security-final-full-suite.txt وSECURITY-AUDIT.md.
- طريقة الاستئناف: فك النسخة في مجلد مستقل، احفظ إعداداتك المحلية والبيانات، شغّل npm ci ثم build وdb:migrate وdev. لا تُشغّل seed أو reset على بيانات موجودة. للتدقيق استخدم قاعدة _test منفصلة كما في AUDIT-RUN.md. لا رفع إلى GitHub، لا وصول إلى بيانات حقيقية.
- المتبقي قبل النشر الحقيقي: ضبط مصدر IP موثوق خلف الوكيل/الحافة ومعايرة الحدود، تحقق مستقل من الأمن والتشغيل، بريد Gmail حقيقي وأجهزة QR والصوت. لا تدّعي النسخة جاهزية طبية أو امتثالاً قانونياً.
