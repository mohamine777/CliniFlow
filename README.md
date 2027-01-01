<p align="center">
  <img src="docs/assets/cliniflow-banner.png" alt="CliniFlow — Connected clinic management" width="100%">
</p>

<h1 align="center">CliniFlow</h1>

<p align="center">
  <strong>A multilingual clinic management and appointment platform.</strong><br>
  Designed for the Algerian healthcare context.
</p>

<p align="center">
  <img alt="Release candidate" src="https://img.shields.io/badge/Release-0017%20candidate-176B5B?style=flat-square">
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js-15-101010?style=flat-square&amp;logo=nextdotjs">
  <img alt="NestJS" src="https://img.shields.io/badge/NestJS-11-E0234E?style=flat-square&amp;logo=nestjs">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&amp;logo=typescript&amp;logoColor=white">
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&amp;logo=postgresql&amp;logoColor=white">
  <img alt="Docker" src="https://img.shields.io/badge/Docker-2496ED?style=flat-square&amp;logo=docker&amp;logoColor=white">
</p>

<p align="center">
  <a href="https://cliniflow-live-demo.mohamedamine-chelig.workers.dev/ar"><img alt="Launch CliniFlow Live Demo" src="https://img.shields.io/badge/Live%20Demo-Open%20CliniFlow-176B5B?style=for-the-badge&amp;logo=cloudflare&amp;logoColor=white"></a>
</p>

<p align="center">
  <a href="https://cliniflow-live-demo.mohamedamine-chelig.workers.dev/ar">العربية</a> · <a href="https://cliniflow-live-demo.mohamedamine-chelig.workers.dev/fr">Français</a> · <a href="https://cliniflow-live-demo.mohamedamine-chelig.workers.dev/en">English</a>
</p>

> **Live demo:** Explore the Emerald interface with fictional data and simulated patient, doctor, reception and administration workflows. The public Cloudflare demo is independent of the full-stack release candidate; it does not use the production database, real authentication, OTP or actual payments. Do not enter real patient information.

<p align="center">
  <a href="#overview">Overview</a> ·
  <a href="#interface-preview">Interface</a> ·
  <a href="#key-features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#quality-and-verification">Testing</a> ·
  <a href="#security-and-release-status">Security</a>
</p>

> [!NOTE]
> **Source branch:** The default `main` branch preserves the original project foundation. The features, setup instructions and verification results below describe the current [production candidate](https://github.com/mohamine777/CliniFlow/tree/release/production-candidate). Use that branch to explore or run the latest implementation.

> [!IMPORTANT]
> This is a **locally verified release candidate**, intended for development and synthetic-data staging. It is not a live healthcare service or a certified clinical system. Real infrastructure, recovery, privacy, and clinical release gates remain open. Do not enter real patient information.

## Overview

CliniFlow addresses the fragmented appointment journey by connecting four essential workflows: finding the right specialist, reserving an available visit, managing the clinic's waiting queue, and documenting the consultation and its payment.

The application supports multiple clinics and specialties within a shared platform. Each clinic has a dedicated workspace, with access determined by the user's authenticated identity and clinic membership. The Emerald interface provides responsive layouts, light and dark themes, and localized navigation in Arabic (RTL), French, and English.

## Interface preview

The following Emerald UI design previews illustrate the French-language patient experience. They are approved interface references, not screenshots captured from a running deployment. Names, photos and appointment details are illustrative.

<table>
  <tr>
    <td width="50%"><img src="docs/assets/doctor-directory.webp" alt="Emerald UI concept for the doctor directory" width="100%"></td>
    <td width="50%"><img src="docs/assets/appointment-booking.webp" alt="Emerald UI concept for appointment booking" width="100%"></td>
  </tr>
  <tr>
    <td align="center"><strong>Doctor discovery</strong><br>Location, specialty and availability filters.</td>
    <td align="center"><strong>Appointment booking</strong><br>Doctor profile, schedule and visit summary.</td>
  </tr>
</table>

## Key features

| Workspace | Capabilities |
| --- | --- |
| **Patient** | Find doctors by location, specialty, date and availability; register and sign in; book, reschedule or cancel visits; access QR tickets, prescriptions, released records, receipts and family appointments. |
| **Doctor** | Manage personal availability and capacity; edit professional profile and photo; call patients from the queue; document encounters, issue prescriptions, and schedule surgery within authorized care workflows. |
| **Reception** | Register walk-in patients, assist with account activation, manage appointments and QR check-in, monitor arrivals, record payments and print invoices. |
| **Clinic administration** | Manage doctor and reception accounts, clinic resources and schedules; review role-scoped operations and financial activity; retire eligible physician accounts while preserving historical clinical and financial records. |
| **Waiting-room display** | Paired display with ticket numbers, room assignments, queue status and multilingual voice-announcement support. |

### Platform capabilities

- **Doctor marketplace:** location and specialty filters, doctor profiles, consultation fees, and bookable appointments.
- **Scheduling and capacity:** morning and afternoon sessions, limits, breaks, exceptions, and database-backed conflict detection.
- **Visit management:** appointment confirmation, QR issuance and arrival validation, queue transitions, and rescheduling with transactional reservation handling.
- **Clinical and financial workflows:** physician-authored records, prescription printing, surgery scheduling, billing and payments.
- **Localization:** Arabic, French and English, including right-to-left layout and DZD-oriented pricing.
- **Security-minded design:** session and CSRF protections, database-backed authorization, tenant isolation, audit events and safe credential configuration.

## Architecture

CliniFlow uses an npm-workspace monorepo with a Next.js front end, a modular NestJS REST API, shared validation contracts and PostgreSQL persistence.

```mermaid
flowchart LR
    Actors["Patients, physicians, reception, administrators"] --> Gateway["HTTPS gateway (Nginx)"]
    Gateway --> Web["Next.js web application"]
    Gateway --> API["NestJS REST API"]
    Web -. "Same-origin API requests" .-> API
    API --> DB[("PostgreSQL")]
    API -. "Transactional email adapter" .-> Mail["Synthetic capture in staging / configured Gmail in production"]
    Owner["Offline migration and provisioning jobs"] --> DB
```

The gateway, database and application runtime are separated in the deployment configuration. The staging gateway binds to loopback only; no public database or API port is published. Production-mode API startup checks the database role, schema and configuration before accepting requests.

### Technology stack

| Layer | Technologies |
| --- | --- |
| Front end | Next.js 15, React 19, TypeScript, CSS / Tailwind tooling, Lucide icons |
| Back end | NestJS 11, Node.js, REST, Zod, Nodemailer |
| Persistence | PostgreSQL, SQL migrations, Row-Level Security, transactions and exclusion constraints |
| Tooling | npm workspaces, ESLint, TypeScript, Node.js test runner, Python Playwright, Chromium |
| Infrastructure | Docker Compose, Nginx, HTTPS, health checks and encrypted backup/restore scripts |
| Continuous verification | GitHub Actions verification workflow (manual / pull request; no deployment job) |

### Repository structure

```text
CliniFlow/
├── apps/
│   ├── api/                   # NestJS API and business logic
│   └── web/                   # Next.js app and Emerald interface
├── packages/
│   ├── contracts/             # Shared schemas, errors and translations
│   └── db/                    # PostgreSQL migrations, seed and provisioning
├── tests/
│   ├── e2e/                   # Original database-backed acceptance tests
│   └── audit/                 # Security, browser and production-mode checks
├── infra/
│   ├── production/            # Deployment and encrypted recovery candidates
│   └── staging/               # Isolated local Docker staging
├── audit-logs/                # Recorded test and audit evidence
└── .github/workflows/         # Continuous verification configuration
```

## Getting started

Use the `release/production-candidate` branch for the latest audited source snapshot. Work in a new folder and use only synthetic data.

```bash
git clone --branch release/production-candidate https://github.com/mohamine777/CliniFlow.git
cd CliniFlow
```

### Option A — Private Docker staging

Recommended for evaluating the release candidate. Requirements: Node.js 24 LTS, an updated Docker Engine (28+) in Linux-container mode, Docker Compose v2, OpenSSL, and available local port 3443.

Open Docker Desktop, wait for it to start, and run:

```bash
node infra/staging/staging.mjs start
```

Once the health checks pass, open one of the local language routes:

| Language | Local URL |
| --- | --- |
| Arabic | [https://localhost:3443/ar](https://localhost:3443/ar) |
| French | [https://localhost:3443/fr](https://localhost:3443/fr) |
| English | [https://localhost:3443/en](https://localhost:3443/en) |

This helper generates private, distinct credentials and a local TLS certificate, starts an isolated staging database, and checks the application over HTTPS. This mode uses synthetic email capture only; use addresses ending in `@example.test`. There are no shared default login credentials.

Follow the [staging guide](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/infra/staging/README.md) to verify the certificate, obtain a synthetic OTP privately, and provision the first synthetic clinic administrator. Do not disable TLS validation or expose this staging mode to the Internet.

```bash
node infra/staging/staging.mjs status
node infra/staging/staging.mjs smoke
node infra/staging/staging.mjs stop
```

Stopping preserves the isolated staging database volume.

### Option B — Local development

Requirements: Node.js 24 recommended, npm and an isolated local PostgreSQL instance. Follow [AUDIT-RUN.md](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/AUDIT-RUN.md) for the required private configuration and database setup, or [RUN.md](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/RUN.md) for Windows commands.

```bash
npm ci
```

Create a private `.env` from `.env.example`, set distinct generated secrets and the correct owner/application connection URLs, and start the isolated database. Then:

```bash
npm run build
npm run db:migrate
npm run dev
```

The web interface is served on `http://127.0.0.1:3000/ar` (also `/fr` and `/en`); the development API listens on port 4000. Seeding is optional and must only target a disposable synthetic database. Never seed or reset an existing clinical database.

## Quality and verification

The final release-candidate regression was executed against a fresh, isolated PostgreSQL cluster with synthetic mail capture and Chromium browser automation.

| Verification | Recorded result |
| --- | --- |
| Full audit command groups | **20 / 20 passed** |
| Unit tests | **9 / 9 passed** |
| Original database acceptance tests | **6 / 6 passed** |
| Role and language browser combinations | **12 / 12 exercised successfully** |
| Safe login redirect browser cases | **17 / 17 passed** |
| Production-only dependency runtime smoke test | Passed |
| Final npm dependency advisory scan | 0 known findings at the time of the recorded audit |

Evidence: [final regression output](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/audit-logs/21-production-final-full-suite.txt), [production runtime smoke](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/audit-logs/19-production-runtime-verified.txt), [dependency audit](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/audit-logs/17-production-npm-audit-all-after.json), and [security audit](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/SECURITY-AUDIT.md).

To repeat project checks:

```bash
npm run build
npm run lint
npm run typecheck
npm run test
```

For the complete integration, security, and browser regression:

```bash
npm run audit:full
```

The full runner requires an explicitly configured disposable localhost database ending in `_test`, Python Playwright, Pillow, PyYAML, Chromium, and the local ports listed in [AUDIT-RUN.md](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/AUDIT-RUN.md). It resets the test schema; **never point it at development or production data**.

The separate Windows staging preflight was validated locally, including certificate generation, mock email restrictions and static network configuration. Its actual Docker/Nginx execution still requires a private host. The GitHub Actions configuration has not yet been verified by a completed workflow run.

## Security and release status

The production-candidate source includes:

- Durable login throttling and safe post-login navigation.
- Strict clinic and role authorization with database-enforced Row-Level Security.
- Restricted database runtime credentials, migration isolation and production startup guards.
- HTTPS-only production session cookies, validated proxy identity, request origin checks, and private cache policy.
- Safe structured HTTP logging, database timeouts, health probes and graceful shutdown.
- Offline, administrator-approved clinic provisioning and QR ticket lifecycle protections.
- Encrypted backup and isolated restore-drill templates.

Secrets must remain outside source control. Never reuse historical development-only credential defaults; generate and rotate real credentials independently. No real patient data should be committed or uploaded to GitHub.

**Before any real deployment:** validate the infrastructure and valid-domain TLS, rehearse encrypted backup and recovery, verify actual email delivery and physical clinic workflows, implement the required staff authentication policy, and complete independent security, privacy and clinical governance reviews. The recorded dependency audit is time-bound, not proof that the system is vulnerability-free.

See [Production Readiness](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/PRODUCTION-READINESS.md) and [Security Audit](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/SECURITY-AUDIT.md) for precise evidence, boundaries and outstanding release gates.

## Documentation

| Document | Purpose |
| --- | --- |
| [Product requirements](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/PRD.md) | Role definitions, scheduling rules and intended product scope |
| [Architecture](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/ARCHITECTURE.md) · [Database](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/DATABASE.md) · [API contract](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/API.md) | System boundaries, persistence and API behavior |
| [Emerald UI](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/EMERALD-UI.md) · [Design system](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/DESIGN_SYSTEM.md) | Interface, localization and accessibility considerations |
| [Local run guide](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/RUN.md) · [Audit run guide](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/AUDIT-RUN.md) | Configuration and reproducible testing |
| [Production readiness](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/PRODUCTION-READINESS.md) · [Staging guide](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/infra/staging/README.md) | Private rehearsal and production preparation |
| [Security audit](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/SECURITY-AUDIT.md) · [Progress](https://github.com/mohamine777/CliniFlow/blob/release/production-candidate/PROGRESS.md) | Verified findings, milestones and remaining work |

## Project status and contributions

CliniFlow is an actively developed portfolio and engineering project. Improvements should be proposed against the current release branch, preserve the Emerald design and role boundaries, and include relevant regression evidence. Do not include personal health information, credentials, or real clinic data in issues or pull requests.

**License:** No project license has been specified. Public repository visibility does not itself grant permission to redistribute or reuse the code.

---

Developed by [Mohamed Amine Chelig](https://github.com/mohamine777).
