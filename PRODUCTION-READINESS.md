# CliniFlow — Production readiness candidate 0017 (Emerald UI)
Date: 2027-01-01. This is a locally tested **release candidate**, not a deployed or certified medical system. Existing source and real data were not changed; no GitHub push, DNS, Cloudflare resource, public email or public service was created. Preserve the prior Emerald 0016 ZIP and the user's current development database. Do not run synthetic seed, reset scripts or an audit runner on an existing clinical database.

## What was implemented
- Fail-closed production runtime configuration, canonical HTTPS origin, distinct auth/OTP secrets, secure host-scoped session cookie, maximum 24-hour session TTL, exact trusted gateway address, direct-access and hostile-origin rejection. No owner/test/seed/fake-time values permitted in API production process. Existing local/test mode still works over localhost HTTP. No claim of staff MFA or independent penetration testing.
- All API responses use no-store defaults; browser HTTP headers add frame/object/base/form restrictions, referrer and sniffing protection, camera permission for same-origin QR, and no microphone/geolocation permission. This is a limited CSP, **not** a nonce-based script CSP. No visual CSS, page or theme component change.
- Dedicated readiness/liveness probes, database connection and statement timeouts, graceful shutdown, idle-connection error handling, request IDs and safe structured request logs without raw URL, body, headers, IP, identifier or token. Production health masks database role/environment. Compose log rotation configured; external alerts, metrics and centralized retention still need setup.
- New SQL migration 0017_production_readiness.sql (18 SQL files total including 0006b). Application role cannot alter the migration ledger or create objects in public schema. Startup checks the restricted role, ownership, schema version and refuses known synthetic fixture users in production. Migration runner serializes concurrent migrations. Do not point a production runtime at the demo database.
- Offline CLI to provision a newly approved clinic and first administrator from an existing newly registered live-OTP-verified account. No default password, no public provisioning endpoint, one atomic transaction, room and resource, audit event, old session revoked. Previously linked accounts and duplicate slugs fail closed. This is manual operator approval, not finished public clinic registration/approval UI.
- Dependency remediation: Zod 4.6.7 and PostCSS 8.5.35 (actual installed transitive Next dependency; Next stays at 15.5.31). Removed unused Prisma/client and historical generation command; active app has always used SQL migrations and pg. Prisma schema retained as historical reference. New lock verified with clean npm ci, audit includes dev and runtime dependency graph. No known npm findings in the recorded final report; this is not a scan of base images or proof of absence of vulnerabilities.
- Production Compose candidate: single host, Nginx TLS gateway, Next and Nest app containers, PostgreSQL persistent private storage, isolated owner migration job, private API/web/database networks; only gateway maps host ports. App nonroot, health-gated start, restart and log rotation. Separate encrypted backup and non-destructive isolated restore-drill scripts. Docker build, real Nginx config execution, and encrypted backup/restore remain pending because no Docker daemon/CLI or age exists in this test environment.
- Web config converted from TypeScript to equivalent .mjs so Next.js starts with only runtime dependencies and cannot attempt to download a compiler on the production host.

## Go/no-go gates
| Gate | Current evidence / status |
| --- | --- |
| Original business/role/language/visual regression | See final full-suite real logs, including all old 18 groups. |
| Security/auth DB and HTTPS behavior | Production-mode rehearsal with real fresh SCRAM PostgreSQL and local TLS test gateway, mocked SMTP; PROD-01–10. |
| Deployment spec, secret preflight | Static YAML and shell checks; PROD-11–13. NOT a real Docker/Nginx execution. |
| Production-only JS runtime | PROD-14: built Next + Nest runtime with npm ci --omit=dev; Arabic/French/English route and headers. |
| Dependency audit | Before/after npm audit JSON; actual installed versions and lock verification. Container/base-image and OS vulnerability scans not run. |
| Real infrastructure | BLOCKED: choose a host, domain, valid TLS, independently scan/pin images, build and run Compose privately, verify firewall/network paths, review deployment limits. |
| Mail | BLOCKED: test real Gmail sender on a controlled address with permission; verify delivery, quotas/abuse, retry/monitoring. All audit mail captured locally. |
| Recovery and monitoring | BLOCKED: perform encrypted backup + restore drill on chosen host, confirm restore integrity and documented recovery-time/recovery-point objectives, offsite encrypted copies/retention/key management, alerting/on-call. |
| Healthcare data protection | BLOCKED: independent application/infra security review, legal/privacy review for intended jurisdiction and data residency, staff auth/MFA policy, access audits, clinical workflows and incident response. No real patient data until sign-off. |
| Physical workflow | BLOCKED: real scanner, printing, TV announcements, accessibility/usability on actual devices. |

## Review locally (Windows)
Extract in a new folder, preserve the user's private configuration and current development DB. Use RUN.md / AUDIT-RUN.md for development, not the production Compose file. With the existing DB running, use npm.cmd ci, npm.cmd run build, npm.cmd run db:migrate (adds only 0017 to a previously migrated 0016 DB), npm.cmd run dev. Do not run db:seed on existing data. The original localhost routes remain /ar, /fr and /en. The audit runner resets only an explicitly supplied disposable localhost *_test database; use Python Playwright, Pillow, PyYAML and OpenSSL, and ports 4000, 4099, 4012 and 3018. See AUDIT-RUN.md.

## Private staging procedure (only after approval of host/domain)
A Docker-capable Linux host is the intended target. Docker Desktop can be used for private trial, not as an assumption of public medical hosting. This Compose template is a candidate, not an automatically deployed service. A full NestJS / Next.js / PostgreSQL workload needs a suitable persistent server; the current Cloudflare account does not by itself provide that server. Do not spend money or connect a domain without approval.

1. Choose controlled host and DNS hostname. Use a dedicated empty PostgreSQL volume, not a copied demo cluster. Restrict incoming ports 80/443 to approved staging access until release gates close; keep API, web and DB private. Confirm subnet 172.30.91.0/24 does not conflict locally.
2. On the host run `npm ci --ignore-scripts` only if using the local Node preflight script; do not copy node_modules from another OS. In `infra/production`, copy `production.env.example` to private `.env.production` (mode 600, never commit). Generate four independent values using `openssl rand -hex 32` four times; put them in the env file locally. No secrets in terminal logs/conversation. Use the configured Gmail sender and an app password locally. Keep an isolated shell free of conflicting Compose environment overrides. Run:
   ```bash
   node preflight.mjs .env.production
   ```
3. Put the canonical hostname's valid TLS certificate chain and private key at `secrets/tls/fullchain.pem` and `secrets/tls/privkey.pem`. Restrict access. Automate renewal externally and check expiration. This package does not issue certificates or include keys. First run against an access-restricted staging system.
   ```bash
   docker compose --env-file .env.production -f compose.yml config --quiet
   docker compose --env-file .env.production -f compose.yml build
   docker compose --env-file .env.production -f compose.yml up -d
   docker compose --env-file .env.production -f compose.yml ps
   ```
   Do not print the expanded Compose configuration because it contains credentials. Do not expose ports 3000/4000/5432; only the gateway's private staging entrypoint is intended. Inspect service health if migration fails; do not manually edit migration ledger.
4. Validate HTTPS using the actual hostname: homepage /ar, /fr, /en, /api/v1/health/live and /api/v1/health/ready. Verify the gateway rejects a forged Host and forwarded headers, verify two independent clients do not share the same source bucket, verify secure cookie and a no-store authenticated response. Verify origin access firewall and TLS expiry. The test gateway used by PROD-06 is a Node TLS fixture, NOT the packaged Nginx image.
5. Bootstrap the first clinic:
   - A dedicated new intended administrator signs up with email OTP and password using the actual staging server. They must not be linked to a patient or other clinic.
   - An authorized offline operator manually checks clinic identity and approves publication. Copy `clinic.example.json` to `secrets/clinic.json`, filling slug, clinic name, wilaya code/name, commune, address, verified admin email, room code and label. Set `confirm` to `APPROVE_NEW_CLINIC`; use `publish:true` only after actual approval. A draft is not public; a separate draft-to-published administrative workflow is not provided here. Restrict this file (contains information), but make readable to the container's nonroot uid 1000. Do not commit or upload it.
   ```bash
   docker compose --env-file .env.production -f compose.yml --profile ops run --rm provision
   ```
   The user signs in again and opens /ar/admin (or /fr/admin, /en/admin). They can create doctors and secretaries; no default shared credentials. If duplicate or already linked account, provisioning refuses without changing data; don't bypass protection.
6. Verify backups/restore, health alerting, actual browser and physical device workflows before public exposure. Review access to host, Docker socket, env files, TLS keys and database storage with operator; use isolated encrypted storage and restrict privileges.

## Cloudflare choice and boundary
This template is for a direct TLS gateway (e.g. DNS-only record on the chosen hostname). Do not just enable the orange-cloud proxy and assume IP-based throttling continues to separate clients: the immediate peers may be Cloudflare edge addresses. The gateway deliberately overwrites incoming forwarded headers with its own connection address. Before using a proxied configuration, design and test an authenticated Cloudflare-to-origin link (for example zone-specific authenticated origin pulls or a private tunnel with authenticated ingress), restrict all direct bypass paths, configure trusted visitor IP handling specifically for that path, and verify with independent real clients. Use strict authenticated HTTPS between edge and origin; configure bypass for authenticated/dynamic routes and API, never cache personal data. Cache only well-defined static assets. No Cloudflare account, DNS, certificate or tunnel changed here.

Official references consulted:
- Express trust proxy: https://expressjs.com/guide/behind-proxies/
- Docker Compose health/dependency order: https://docs.docker.com/compose/how-tos/startup-order/
- Cloudflare visitor headers / trust: https://developers.cloudflare.com/fundamentals/reference/http-headers/
- PostgreSQL logical dump and restore: https://www.postgresql.org/docs/current/backup-dump.html and https://www.postgresql.org/docs/current/app-pgrestore.html

## Recovery procedure (candidate — run a real drill before launch)
Use an operator-controlled age public recipient and separate protected private identity. On Linux/WSL with Docker, age, OpenSSL and sha256sum installed, set BACKUP_DIR outside source and on private encrypted storage, CLINIFLOW_ENV_FILE to your private env, BACKUP_AGE_RECIPIENT to the approved public key. Run backup.sh. It streams pg_dump custom archive into age encryption, uses restrictive file permissions and checksum on ciphertext, and fails on pipeline errors. No plaintext dump persists on the host. Verify offsite encrypted copy and key recovery; schedule only after agreed retention and monitoring. Do not store backups in Library, GitHub or unapproved public storage.
For an isolated structural restore drill, set BACKUP_FILE to the encrypted dump and BACKUP_AGE_IDENTITY to the local identity file, run restore-drill.sh. It verifies ciphertext digest, creates a **new** throwaway PostgreSQL container with no network or ports and no production volume, restores grants and data with pg_restore, checks current schema, removes the container and anonymous volume. Use only trusted backups. Actual logical restore execution pending. It is not a command to recover a real production database.
Before any real restore, stop writes, confirm restore point and approvals, preserve a separate backup of current data, restore into a replacement cluster and validate row counts, roles/access, clinical/financial records and user workflows. Revoke old sessions and outstanding OTP challenges on the recovered system with authorized procedures before serving traffic. Rollback of code alone does not undo a migration; rehearse recovery, avoid destructive down-migrations in production. Never reuse a backed-up test database for production.

## Evidence
See `SECURITY-AUDIT.md` for the four prior findings and eligible physician deletion. `audit-logs/` preserves actual commands and failures from prior runs, both dependency audits and production preparation. The current final result is recorded in the final test summary. No medical readiness guarantee, compliance certification or public availability claimed.

## Continuous verification candidate
`.github/workflows/ci.yml` provides a manual/pull-request build, dependency advisory gate and full regression using a random-password disposable PostgreSQL container, synthetic SMTP capture and private loopback browser traffic. No deploy job or live environment secrets. It was statically checked, **not run on GitHub**. Review and pin approved workflow actions/image digests to immutable references before using it on a release branch. Local real evidence is in audit-logs.

## Final local verification (fresh isolated database, 2027-01-01)

**20/20 command groups passed, 0 failed, 0 skipped** in the final `npm run audit:full`; 9/9 unit tests, 6/6 original acceptance tests, 12 role/language combinations, 17/17 login redirect browser cases and eligible doctor deletion all passed. Separate PROD-14 runtime-only smoke passed. Initial attempt had runtime config and mock-hook path errors; an intermediate complete run had one lint failure after converting config to JavaScript, now fixed. Raw prior and final logs are preserved. The full build reports a Next-specific ESLint plugin configuration warning; independent project lint and typecheck are clean. Actual Docker/Nginx execution, real SMTP, real-domain TLS, container OS scanning and encrypted restore remain unverified.

The 57 existing UI source files and 17 preexisting migrations are byte-identical to 0016; screenshots for the four French screens are pixel-identical on the final clean run (1440×980). The new migration 0017 brings the total to 18 SQL files. npm audit of all installed dependencies and production-only graph recorded 0 known findings (baseline 7).

```text
production build: PASS
lint: PASS
typecheck: PASS
PROD-11 to PROD-13 deployment configuration static checks: PASS
unit tests: PASS
SEC-03 static migration password check: PASS
original acceptance suite T01-T06: PASS
clean DB for review integration and browser: PASS
dashboard integration review: PASS
reminder worker (mock mail): PASS
schedule review: PASS
12 role-language browser review: PASS
Emerald UI and public doctor photo: PASS
Emerald email OTP signup and recovery in 3 languages: PASS
SEC-04 browser login next redirects: PASS
clean DB for targeted audit and security: PASS
AUD-01 to AUD-04 targeted audit: PASS
DEL-01 doctor account deletion and historical preservation: PASS
SEC-01 SEC-02 SEC-03b: PASS
PROD-01 to PROD-10 production-mode rehearsal: PASS
Commands: 20 passed: 20 failed: 0 skipped: 0
```
