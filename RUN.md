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

## 9. Live queue walkthrough (M3, synthetic data only)
Keep PostgreSQL running. Stop both Node processes before changing branches. Run the following commands after switching to feature/m3-live-queue. Do not reset or reseed an existing development database.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run db:migrate
npm.cmd run dev
```

1. With the existing fixture clock on January 4, book the 10:30 visit on January 5 as patientOne per section 7. Keep the booking. A used fixture may have a different number or occupied slot.
2. Stop npm run dev and restart both services in the same PowerShell window with the following temporary simulation time. Sign in again in separate browser profiles. This freezes the clock. Remove the override with `Remove-Item Env:TEST_CLOCK_ISO` after stopping the demo.
```powershell
$env:TEST_CLOCK_ISO = "2027-01-05T10:35:00+01:00"
npm.cmd run dev
```
3. In /ar/admin use adminA to issue a private display code. On the same computer open http://127.0.0.1:3000/tv/ar in a separate browser profile, enter the code, and connect with sound. French and English are /tv/fr and /tv/en. The code lasts 12 hours of real time. Re-pairing invalidates older codes. Do not share staff credentials with a screen. Browser sound needs a compatible installed voice and a user gesture. After reload, turn sound on again. Localhost is only accessible on this computer.
4. Check in using receptionA via QR image or verified lookup. In /en/visits the waiting patient may request priority review. In /fr/admin choose doctorD1 at Atlas, review the request with a reason and set Disponible. Check that Pause blocks Suivant. Call the next number. Reconnect the TV and verify silence until Rappeler. Commencer clears the public call. Terminer releases the doctor.
5. A deferral lasts five minutes of clinic time. With a frozen clock, advance the override and restart to test eligibility. A no-show retains its reservation for reinstatement.

## 10. Cash desk and daily close (M4)
Keep the isolated PostgreSQL instance running. Stop old Node processes and switch to feature/m4-billing. From the repository root run:

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run db:migrate
npm.cmd run dev
```

No database reset, seed replacement or new credentials are needed. Use synthetic data only.

1. Complete a visit as in section 9. In /ar/admin, /fr/admin or /en/admin sign in as receptionA or adminA. Open Billing & payments below the queue. Refresh to see the completed visit. Already issued visits move out of the unbilled list. Search by ticket, patient or invoice number.
2. Confirm the invoice. Only an administrator may apply a discount with a reason at issuance. UI amounts are in DZD with two decimal places. The API uses integer centimes. The fixture fee of 2500 DZD comes from the booking. Recording 1000 DZD in cash leaves 1500 DZD. Record the balance using another method if desired.
3. Choose A4 or 80 mm and print. For thermal output select an 80 mm roll in the printer settings and disable browser page headers/footers. Reprints are read only. Entries record payments received outside CliniFlow. No payment processor or bank connection is used.
4. As adminA select a date and open Daily report. The report uses clinic-local days. Receipts include payments on older invoices. Outstanding includes debts from earlier dates. To correct a payment, open its invoice, select Reverse, supply the reason and confirm. A full compensating entry reopens that balance. This does not transfer funds.
5. Refresh before reconciling with another cashier. Check the ledger after any network interruption. The open register refreshes every 15 seconds while visible and outside a dialog. Invoice and report dialogs are snapshots, reopen them for current data.

## 11. Clinical simulation (M5)
Use fictitious data only. The sample templates, roster, procedure blocks and prescription printouts require independent clinical and privacy review before operational use. Do not submit real medical information.

Stop both Node processes. Keep PostgreSQL running, switch to feature/m5-clinical-records, then run from the repository root:

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run db:migrate
npm.cmd run dev
```

Migration 0008 adds the M5 tables and recognizes the synthetic Atlas fixtures on upgrade. No database reset or re-seed needed. Fresh demos should run the usual db:seed after migration. Sections 7 and 9 describe the demo booking and arrival.

1. Use doctorD1 at Atlas in /en/admin. Start or complete the consultation in the queue. Open Medical records and refresh. Search by ticket, patient or file number. Only assigned consultations in progress or completed are eligible.
2. Select the visit. Save a private note. Open the same tab again to append an amendment with a reason. History keeps prior versions. The doctor sees only visits assigned to them in that clinic.
3. Create a synthetic visit summary or prescription using placeholder text only. Expand its version in History, read it and explicitly release after review. A draft amendment does not replace the released copy until separately reviewed. Withdraw the old document immediately if it should no longer be available. Withdrawal cannot recall copies already opened, saved or printed.
4. In a separate browser profile use patientOne at /ar/visits. Open My documents, refresh and choose a released document to print. Private notes are never listed. Only verified self links are supported.
5. On the doctor's Surgery tab choose a future date in Algiers time and enter preparation, procedure and cleanup durations in minutes. Demo D1, theatre 05, team A and kit A are synthetic resources, not practitioner credentials. Confirm and inspect the entire reserved window under History. Cancellation requires a reason and is available before preparation begins. The pilot uses a seeded roster, without a credentialing interface.

## 12. Marketplace pilot (M6)
Use synthetic accounts. Stop Node processes and keep PostgreSQL running. Switch to feature/m6-marketplace and run:

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run db:migrate
npm.cmd run dev
```

No reseed required. Use separate browser profiles for simultaneous sessions.

1. In /en/admin an authenticated user submits Register a clinic. A user without memberships gets the form directly. The operator account reviews requests at the same URL. Enter a reason to approve or reject. The applicant refreshes and reopens the workspace. Approval creates an admin membership and room 01. Add an affiliated doctor, a published service and available hours before expecting marketplace search results.
2. For a repeatable same-day demo with the default clock on January 4 at 09:00, use doctorD1 at Atlas. Create disjoint 14:00–15:00 and 16:00–17:00 hybrid shifts with 30-minute visits, capacity 2 and one walk-in place each. Adjust the date for other clocks. The reception picker groups hybrid walk-ins by shift and suggests the first reserved seat or the first free public seat.
3. Have patientOne book 14:00. As patientTwo, open /ar/visits, search full slots and join the waitlist for 14:00. In patientOne's /en/visits choose Reschedule and confirm 16:00. patientTwo can now accept the 14:00 offer. Polling runs every 15 seconds or refresh manually. On a frozen fixture clock, time does not pass. Advance TEST_CLOCK_ISO and restart development servers to simulate expiry, or leave to pass the seat immediately.
4. Enable reminders under Waitlist & reminders. Upcoming visits within 24 hours appear while My visits is open. No email, SMS or push delivery. Under Family, enter the other account's exact identifier, confirm consent and have that account accept. Either party can remove access. Only future confirmed times and clinic names are shared.
5. In /fr/admin adminA can compare 7, 30 and 90 days of aggregate appointment activity. Periods end today in Algeria. Moved bookings are excluded. Cancelled visits are included in totals and separately counted.

## Account access after M6

Stop the web and API processes. Keep PostgreSQL running. With an existing seeded local database and your original .env, run npm.cmd ci, npm.cmd run build, npm.cmd run db:migrate and npm.cmd run dev in order. No reseed required.

- /ar/signup creates a patient with a unique username (3–60 Latin letters, digits, dot, underscore or hyphen) and password (12–128 characters). Existing patient files require a clinic invitation to claim. Do not sign up again to claim one.
- /ar/login accepts patientOne or adminA with the local DEMO_USER_PASSWORD from .env. Never share this value. Patients land on visits and staff on admin unless continuing a local link. Substitute fr or en for ar.
- Admin → Doctors & staff → Doctor. Enter the name, username, specialty and fee in DZD. Give the username and private activation code to the doctor in person. On the login page open Activate invitation, set a password and sign in. New codes replace previous codes. Use Suspend for temporary restrictions.
