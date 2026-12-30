# Architecture and decisions
## Local first
One npm workspace, modular NestJS API and Next.js App Router web client. Use a supported Node LTS compatible with both and pin the tested version. Prisma + PostgreSQL, raw SQL migrations for exclusions and row policies. Tailwind and accessible component primitives. Docker Compose for local database. Add Redis/BullMQ only for background jobs or replicated Socket.IO. No dependency on an external AI model at runtime.

|Path|Owner|
|---|---|
|apps/web|Public directory, patient area, staff workspaces, wall display|
|apps/api|Identity, tenancy, directory, scheduling, queue, billing, records|
|packages/contracts|Validated DTOs, error codes, event schemas, translations keys|
|packages/db|Schema, migrations, synthetic seed, test clock adapter|
|tests/e2e|Browser flows and concurrent API tests|
|infra|Local compose, health checks and backup rehearsal|

## Request lifecycle
Web routes /ar, /fr and /en share a same-origin /api gateway. Session stored server-side. Use HttpOnly cookies, Secure on HTTPS, SameSite and CSRF checks for mutations. No staff tokens in browser storage. Reject unrecognized fields. Enforce endpoint-specific policies and return minimum fields. Keep published listings in a limited projection. Patient history across clinics is assembled from verified patient links, never by granting unscoped table access.
Use one transaction for booking, audit entry and outbox event. Publish only committed events. Workers retry idempotently. A failed notification must never roll back a confirmed visit. The database owns occupancy, not caches.
Socket.IO rooms are authorized at join and revalidated on revocation. Separate staff, personal and display projections. Clients ignore old sequence numbers and request a fresh snapshot on reconnect. Provide polling fallback. Display goes blank after a configurable stale timeout. Do not replay missed speech.
## Connectivity
MVP shows a disconnected banner, blocks mutations and rechecks before retry. No sensitive browser caching. Later local gateway can own a reserved pool of seats during outages. Synchronize unique operations, detect conflicts and route ambiguous matches to staff. Test recovery before promising offline support.
## Hosting boundary
Use synthetic data until RELEASE.md gates pass. A static Pages export alone cannot host the API, private storage, sessions or persistent sockets. Evaluate hosting and local data rules separately. Default local development incurs no paid integrations.
