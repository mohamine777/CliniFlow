# CliniFlow 0017 — Emerald UI + production readiness candidate
This archive is a complete source snapshot of the isolated dashboard-review implementation, not a download from the user's Windows machine and not the remote main branch. No real .env, database data, token, dependency folder, or build output is included. The blank .env.example is only a configuration template. The historic CliniFlow-Audit-Evidence.txt is preserved byte-for-byte; see SECURITY-AUDIT.md for current statuses.

## Historical reconstruction of the 0014 base
- Restore build configs, project documentation, lockfile, original T01–T06 test workspace and Prisma/infra files from the earlier local project base; overlay the current source and all 15 SQL files (0001–0014, including 0006b). The Prisma schema is historical; the active implementation uses pg and SQL migrations.
- No visual redesign or operational feature additions. Two comments explain intentionally empty theme-storage fallback catches, without changing behavior.
- Remove the hardcoded PostgreSQL role/owner passwords, API CSRF fallback and credential defaults in tests. The migration runner provisions a newly created cliniflow_app role from the matching application database URL; existing role credentials are not silently overwritten. Original migration names and permissions are retained; an already-applied 0002 will not rerun.
- Add the missing declared nodemailer dependency and TypeScript definitions matching the tested installed versions.
- Include full security and regression tests, previous raw evidence, and the actual command logs. SMTP is mocked; no live mail is sent.

## Fresh local installation (Windows)
Extract to a NEW folder, not over your existing project. Keep a backup of any current database and configuration. Do not point this source snapshot at real patient data.

1. Install Node/npm and local PostgreSQL. From the extracted CliniFlow folder, run:
   ```powershell
   npm.cmd ci
   Copy-Item .env.example .env
   ```
2. Generate your own distinct strong owner, application-role, CSRF, and synthetic-account passwords, and fill the four DATABASE/TEST_DATABASE URLs and CSRF_SECRET, DEMO_USER_PASSWORD in .env. Use the same application-role password across the two local databases in the same PostgreSQL cluster. Do not paste credentials into chat. OTP/Gmail config is optional for local startup.
3. Set LOCAL_PG_PASSWORD in your current PowerShell to the owner password (not the application password) before invoking the local PostgreSQL setup. The setup script now refuses to use any implicit default.
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\infra\init-local-pg.ps1
   npm.cmd run build
   npm.cmd run db:migrate
   npm.cmd run db:seed
   npm.cmd run dev
   ```
   Seed only disposable synthetic data. Use http://127.0.0.1:3000/fr, /ar, or /en. Refer to RUN.md for fixture identifiers. For an existing cluster previously initialized with a static role password, rotate the role passwords deliberately through PostgreSQL (e.g. psql's interactive password command) and update .env; this snapshot does not silently rotate existing credentials.
4. For Docker see infra/docker-compose.yml (explicit LOCAL_PG_PASSWORD required). Adjust URLs for its port.

## Run every current test on a clean, disposable database
The full runner RESETS the public schema of the database you explicitly provide. Use a new localhost database with a name ending in _test, NEVER a dev/production database. Ensure ports 4000, 4099, 4012 and 3018 are free. Set TEST_DATABASE_MIGRATION_URL and TEST_DATABASE_URL in the current shell (not just .env); do not expose the values. The runner rejects non-loopback or non-_test URLs. It generates its own test secrets and mock mail capture, never uses your real Gmail account, and removes temporary mail data when done.

Install Python Playwright and Pillow for browser tests:
```powershell
python -m pip install playwright pillow pyyaml
python -m playwright install chromium
npm.cmd run audit:full
```
Optional CHROMIUM_EXECUTABLE points at a locally installed compatible Chromium executable. PYTHON_EXECUTABLE overrides the default Python command. The test runner reports each command's exit code and keeps running later checks after test failures. No test assertion is weakened. If a required service fails to start, dependent tests are explicitly skipped. The server configuration used for the audit is synthetic, loopback-only; no production deployment.

## Test inventory
- packages/contracts/src/contracts.test.ts, apps/api/src/api.unit.test.ts: unit suite
- tests/e2e/src/acceptance.test.ts: original T01–T06 suite, environment-based credentials only
- review-test.mjs, review-reminder.mjs, review-schedules.mjs, audit-targeted.mjs: prior audit assertions, portable capture path
- tests/audit/review-ui.py: prior Chromium roles/language workflow, synthetic photo
- tests/audit/static-password.test.mjs, security.test.mjs, redirect_test.py: four requested security issues
- tests/audit/run-full.mjs: build, lint, typecheck, unit, acceptance, integration, schedule, browser, targeted and security orchestration
- CliniFlow-Audit-Evidence.txt: historical logs and exact test sources, unchanged
- audit-logs/: actual runs, including initial build failure/skipped runtime tests, original credential finding, final run

## Emerald UI retest
The original Emerald UI-only update made no migration changes. The current security follow-up adds 0015 and 0016 (17 SQL migrations total, including 0006b). New browser tests: `tests/audit/emerald-ui.py` (real doctor photo upload/change/removal, directory and booking image, routes, QR dialogue, reschedule selection and responsive patient UI) and `tests/audit/emerald-auth-flow.py` (registration, OTP, reset and phone login in AR/FR/EN). Both are invoked by the full audit script. The previous family-form browser test now opens the collapsed "Add family member" form before interacting with it; all previous assertions remain. The tests use the audit-only local mail capture, never a real Gmail account.

## Security follow-up
- Run `npm.cmd run build` and `npm.cmd run db:migrate` in the new source copy to apply 0015 and 0016. They are additive migrations; do not reset or seed an existing database. Use a backup and your locally maintained configuration. Do not rotate passwords implicitly.
- New tests: `tests/audit/doctor-deletion.test.mjs` and expanded `tests/audit/security.test.mjs`, `tests/audit/redirect_test.py`. Actual runtime output is in `audit-logs/09-security-final-full-suite.txt`.
- Password login uses a durable 15-minute fixed-window budget (8 attempts per account, 120 requests per connection source) with keyed digests and auth-only RLS. For direct connections, the source is the peer IP; untrusted forwarding headers are ignored. The existing local Next.js proxy can aggregate all browser clients into the same source budget. Before any public deployment, configure and verify a trusted proxy/edge architecture and calibrate limits for real traffic.
- Do not delete clinical or financial history. Permanent deletion applies to an eligible single-clinic, doctor-only login; shared accounts, outstanding schedules/visits/surgeries and unrelated user references deliberately block it. Retire the doctor only after resolving these conditions.

## Production-mode rehearsal
The current full runner also calls production-config.py (static) and production.test.mjs (real TLS local gateway, fresh schema and mock mail, offline clinic provision, security headers, readiness and safe logging). It requires OpenSSL and localhost loopback aliases 127.0.0.2–4. No production database is allowed. A separate built copy with runtime dependencies only is used for production-runtime-smoke.mjs (PROD-14). Read PRODUCTION-READINESS.md for setup and outstanding deployment gates.
