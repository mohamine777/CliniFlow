# CliniFlow — Emerald UI
Local-only redesign of the 0014 audited source snapshot. This is a separate source copy, not a modification or deployment of the Windows working tree or GitHub repository. No database migration was added or changed. All fifteen SQL migration files (0001–0014, including 0006b) and existing test suites remain included. No actual patient data, configuration secrets, or live mail.

## Design scope
- Home / directory: centered title and search (all 69 wilayas, 50 specialties, date), expandable specialty list and quick filters, availability, fee, sort, public doctor cards.
- Doctor and booking page: professional profile, image, service, calendar, morning/afternoon slots, appointment summary and actual booking. User-entered profile text is not machine-translated.
- Account access: three independent, functional cards on login, signup and recovery routes. Phone and email, password and confirmation, email-only OTP, activation code options, session-dependent navigation. Layout stacks on small screens, placing the requested form first.
- Patient visits: upcoming appointments, history, visit statistics (expandable), actual QR issuance and printing, direct rescheduling control, cancel, settings, record/prescriptions, family, payment receipts, rating and reminders.
- Clinic workspaces and TV: shared emerald palette; existing navigation, controls, dark theme and role-based authorization remain. Existing local-only safety notice remains appropriate for this synthetic snapshot.
- No stock images, fake practitioners, fake tickets, or new UI-only dummy data: a doctor's own uploaded photo is displayed; initials are used without a photo. QR codes are generated only upon a user action; generating a replacement invalidates the previous QR. All three languages (AR RTL, FR, EN) retain routes, local labels, and direction.

## Physician profile photo
1. Sign in as an authorized doctor (use the existing synthetic account when evaluating locally).
2. Open `/{lang}/admin` and select **تعديل ملفي المهني / Modifier mon profil professionnel / Edit professional profile**.
3. The **Professional profile** section provides picture upload (JPEG, PNG or WebP, max 10 MB before the browser scales/compresses it), biography, and qualifications. Click Save profile.
4. Published affiliations display the persisted picture on directory doctor cards and booking pages. Remove photo and save to restore initials. A doctor can edit their own professional profile; storage and role checks are unchanged, and this does not change their email, password, specialty, or assigned clinic.
   
Implementation: `apps/web/src/components/Care.tsx`, `AdminClient.tsx`, `ui/DoctorCard.tsx`, `BookingClient.tsx`.
API: `POST /api/v1/clinics/:clinicId/care/profile`, `GET /api/v1/care/profile/:affiliationId`; PostgreSQL `care_profiles`, `practitioners`, `affiliations`. See `tests/audit/emerald-ui.py` for the UI and public API image round-trip assertions.

## Regression evidence map
| Scope | Screens (replace lang with ar/fr/en) | API endpoints under /api/v1 | Relevant persisted tables | Regression source |
|---|---|---|---|---|
| Marketplace and booking | /{lang}, /{lang}/affiliations/:id | GET /directory, GET /affiliations/:id/slots, POST /me/bookings | clinics, practitioners, affiliations, specialties, shifts, slots, appointments, reservations | original T03–T06, emerald-ui.py |
| Doctor profile | /{lang}/admin, /{lang}, /{lang}/affiliations/:id | POST /clinics/:id/care/profile, GET /care/profile/:id | care_profiles, practitioners, affiliations | review-test.mjs, review-ui.py, emerald-ui.py |
| Signup and reset | /{lang}/register, /{lang}/login, /{lang}/forgot-password | POST /sessions/otp, /sessions/register, /sessions/reset-password, /sessions; GET /sessions/current | auth_challenges, users, credentials, sessions | audit-targeted.mjs, emerald-auth-flow.py |
| Patient and family | /{lang}/visits | GET /me/bookings, GET /me/care, POST /me/care/family, /me/care/move, /me/bookings/:id/cancel, /tickets | appointments, reservations, visit_passes, care_records, care_family, care_invoices | review-test.mjs, review-ui.py, emerald-ui.py |
| Staff workspaces / TV | /{lang}/admin, /tv/{lang} | clinic-scoped staff endpoints, care and queue | memberships, practitioners, appointments, arrivals, live_claims, screen_keys, care_records, care_surgeries, care_invoices | review-test.mjs, review-schedules.mjs, review-ui.py |
   
See actual run logs for results rather than assuming success from this inventory. Earlier evidence is preserved. The later 0016 security follow-up verified eligible permanent doctor deletion and closed SEC-01/SEC-04; see SECURITY-AUDIT.md for current evidence and safety boundaries.

## Review and run
- Extract into a **new folder**. Preserve your existing source, config, and database. Follow AUDIT-RUN.md for setup with local credentials and a dedicated test database, and RUN.md for local development. Do not run tests on a dev or production DB.
- `npm.cmd ci` (on Windows), configure `.env` locally, start isolated PostgreSQL, run `npm.cmd run build`, then `npm.cmd run db:migrate` and `npm.cmd run dev`. Do not rerun a synthetic seed against existing data; seed only a disposable local demonstration database.
- Visit http://127.0.0.1:3000/ar (also /fr and /en) after services have started.
- Full audit: `npm.cmd run audit:full` as in AUDIT-RUN.md. The test runner uses mock SMTP, a real disposable PostgreSQL database, and Chromium. It never sends email to a real address. 
- For this release the test logs are in audit-logs; the source manifest provides file checksums.

## Historical Emerald UI-only test results (before security follow-up)
Final fresh-cluster run (audit-logs/06-emerald-final-full-suite.txt): **17 groups: 15 PASS, 2 FAIL, 0 skipped**. Unit tests 9/9; original acceptance T01–T06 6/6. All four roles in all three languages passed the browser regression, and both new Emerald browser groups passed. The two failures are pre-existing SEC-01 and SEC-04; they were not fixed by this UI task. See SECURITY-AUDIT.md for exact failure scope. Doctor deletion remains Partial, and no actual Gmail delivery or physical scanner/TV audio was validated.

## Current security follow-up test result (0016)
The two security fixes were made without altering the Emerald design, CSS/layout, theme switch, profile-picture editor, or AR/FR/EN navigation labels. The only visible addition is a localized rate-limit error on the existing login form. Real Chromium reran all role/language, Emerald and email OTP browser groups. Final audit: **18/18 command groups passed, zero failed or skipped**; 17/17 browser next redirect cases; account deletion verified for eligible accounts with medical history preserved. See SECURITY-AUDIT.md and audit-logs/09-security-final-full-suite.txt.

## Production follow-up (0017)
All 57 original `apps/web/src` files are byte-identical to the Emerald Secure 0016 release. No changes to pages, layouts, CSS, theme toggle, profile picture or translations. The Next.js configuration is now equivalent JavaScript plus production HTTP security headers; see the separate production evidence and actual browser regression logs.
