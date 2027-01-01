> **0017 Emerald production candidate:** see AUDIT-RUN.md for updated secret provisioning and full regression instructions. Never use the _test reset runner on your existing development database. Set LOCAL_PG_PASSWORD before starting the local PostgreSQL script.

# CliniFlow • Local Run Guide (Windows PowerShell)

> Use `npm.cmd` in Windows PowerShell if execution policy blocks `npm.ps1`.
> All accounts and visits in this environment are synthetic demo fixtures only.

## 1. Local URLs & Ports
- **Web App (Arabic RTL default):** `http://127.0.0.1:3000/ar`
- **Web App (French LTR):** `http://127.0.0.1:3000/fr`
- **Web App (English LTR):** `http://127.0.0.1:3000/en`
- **Same-origin API proxy:** `http://127.0.0.1:3000/api/v1/health`
- **Direct NestJS API:** `http://127.0.0.1:4000/api/v1/health`
- **Isolated local PostgreSQL 19 cluster:** `127.0.0.1:5439` (`cliniflow_dev` and `cliniflow_test`)
- **Alternative Docker Compose PostgreSQL 17:** `127.0.0.1:5433` (`infra/docker-compose.yml`)

## 2. Environment Setup
If `.env` does not exist yet, copy `.env.example` to `.env` and fill in local values (`DATABASE_MIGRATION_URL`, `DATABASE_URL`, `TEST_DATABASE_MIGRATION_URL`, `TEST_DATABASE_URL`, `CSRF_SECRET`, `DEMO_USER_PASSWORD`). Keep `.env` untracked.

```powershell
Set-Location C:\my_prog\CliniFlow
Copy-Item .env.example .env
```

## 3. Install Dependencies
```powershell
Set-Location C:\my_prog\CliniFlow
npm.cmd install --no-audit --no-fund
```

## 4. Start Isolated PostgreSQL
### Option A — Local isolated PostgreSQL 19 cluster (no Docker daemon needed)
```powershell
Set-Location C:\my_prog\CliniFlow
powershell -ExecutionPolicy Bypass -File .\infra\init-local-pg.ps1
```
To stop it later:
```powershell
powershell -ExecutionPolicy Bypass -File .\infra\stop-local-pg.ps1
```

### Option B — Docker Compose (when Docker Desktop is running)
```powershell
Set-Location C:\my_prog\CliniFlow
docker compose -f .\infra\docker-compose.yml up -d
```
*(Update ports in `.env` from `5439` to `5433` if using Option B.)*

## 5. Build, Migrate & Seed
```powershell
Set-Location C:\my_prog\CliniFlow
npm.cmd run build
npm.cmd run db:migrate
npm.cmd run db:seed
```
- Fixture clock (`TEST_CLOCK_ISO` in `.env`): `2027-01-04T09:00:00+01:00`
- Fixture visit day (`SEED_MODE=fixture`): `2027-01-05`
- Time zone: `Africa/Algiers`

## 6. Run the App Locally
In PowerShell (runs API on `4000` and Web on `3000` together):
```powershell
Set-Location C:\my_prog\CliniFlow
npm.cmd run dev
```
Or run in two separate terminals:
```powershell
# Terminal 1 (API)
Set-Location C:\my_prog\CliniFlow
npm.cmd run dev:api

# Terminal 2 (Web)
Set-Location C:\my_prog\CliniFlow
npm.cmd run dev:web
```

## 7. Demo Sign-In Steps (Synthetic Accounts)
Open `http://127.0.0.1:3000/ar/login` (or `/fr/login`, `/en/login`).
Enter one of the synthetic identifiers below and the value of `DEMO_USER_PASSWORD` from your local `.env` file:

| Identifier | Role / Scope |
|---|---|
| `patientOne` | Patient (can book & cancel own visits) |
| `patientTwo` | Patient (for competing booking / isolation checks) |
| `adminA` | Clinic Admin — Clinique Démo Atlas (Tissemsilt) |
| `adminB` | Clinic Admin — Clinique Démo Horizon (Oran) |
| `receptionA` | Secretary — Clinique Démo Atlas |
| `doctorD1` | Doctor (Cardiology, Clinics A & B) |
| `doctorD2` | Doctor (Dentistry, Clinic A) |
| `operator` | Platform Operator (no clinical/patient access) |

### Suggested Manual Walkthrough (Tissemsilt Cardiology)
1. Visit `http://127.0.0.1:3000/ar?wilaya=Tissemsilt&specialty=cardiology&date=2027-01-05`
2. Open **Clinique Démo Atlas / Dr. Demo Mansour**.
3. Verify only **`10:30`** is offered at **`2,500 DZD`** (no `10:00` break slot, no `14:00` Clinic B slot).
4. Sign in as `patientOne`, select `10:30`, and click **تأكيد الحجز**.
5. Verify ticket **`C-024`** is returned and persists in **مواعيدي** (`/ar/visits`).
6. Return to the directory for `2027-01-05` and confirm `10:30` is gone.
7. Optionally cancel the booking from `/ar/visits` and verify `10:30` reappears.

## 8. Run Checks & Tests
```powershell
Set-Location C:\my_prog\CliniFlow
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run test
npm.cmd run test:e2e
```
*(Ensure isolated PostgreSQL is running before `npm.cmd run test:e2e`.)*
