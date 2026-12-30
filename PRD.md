# CliniFlow • product requirements v0.1
## Outcome
A person can find the next suitable appointment across clinics, book once, check in and hear their number called. The clinic can reconcile every arrived visit with a disposition and invoice. Pilot market assumption: Algeria, Africa/Algiers, DZD. Responsive web first. Changeable defaults are marked below.

## People and boundaries
|Actor|Allowed|Boundary|
|---|---|---|
|Visitor|Filter published clinics by wilaya, commune, specialty, language and next available date. Compare fees, address and appointment mode.|No patient roster or private staff schedules.|
|Patient|Manage own appointments, ticket, queue position and released documents across clinics.|No access to another person's records. Dependents require verified delegation later.|
|Platform operator|Approve clinic publication, manage subscription status and audit administrative changes.|No default chart access or impersonation.|
|Clinic admin|Invite, activate, suspend and assign doctor, secretary and patient accounts. Manage rooms, services, rates and clinic reports.|No chart access merely by holding admin role.|
|Secretary|Find or register local patients, invite account holders, book by phone or walk-in, print, check in, collect payment.|No clinical notes, no password visibility or account takeover.|
|Doctor / surgeon|Manage own sessions, call patients, document assigned visits, release prescriptions, request follow-up or surgery.|Only authorized care relationships in active clinic.|
|Display / scanner|Paired device for a clinic and waiting area, limited to display or arrival confirmation.|No staff privileges. Revoke pairing independently.|

## Accounts and registration
An account authenticates a human. A clinical file belongs to one clinic. A doctor can work in multiple clinics with separate permissions. Staff provisioning creates a pending login and membership, then a one-time activation. Suspension immediately blocks that clinic's sessions. Never share credentials.
At reception, search before creating. Shared phone numbers are possible. Show masked candidates and verify identity in person. Allow a local file and paper booking without email, smartphone or login. Offer an optional printed single-use activation code after identity verification. Patient sets credentials privately later. If a login exists, require proof before linking. Never merge by phone automatically. A visit is never lost because an invite expired.

## Appointment rules
1. Each clinic publishes verified doctor affiliations, fees per service, languages, access information and appointment modes. Hide suspended listings. Sort by earliest suitable availability with stable tie-breakers. No ranking based on clinical outcomes.
2. Doctor chooses recurring weekdays, morning only or split shifts, breaks, duration, maximum visits, days off and operation blocks. Generate dated sessions 30 days ahead by default. Capacity is the lesser of configured limit and complete non-overlapping slots after exclusions. Reserve configurable seats within that limit for walk-ins. Public calendar hides reserved seats.
3. MVP uses dated time slots. Later add numbered shifts and hybrid scheduling. In hybrid, assign walk-ins the next available reserved or released slot. At capacity offer a waitlist, never silently exceed the limit. Changes to occupied hours require explicit rebooking or cancellation with history.
4. Cancellation before start frees the slot exactly once. Rescheduling acquires a new seat and releases the old in one transaction. Keep the old booking on failure. A waitlist offer may hold a released seat for 10 minutes, then pass it to the next opted-in person.
5. Urgent requests go to authorized clinical staff for review. A human records the decision and reason. No self-assigned priority, automated triage or emergency-care promises.

## Arrival to discharge
Ticket shows clinic, appointment date and local time, public number, room, QR and fallback reference. A clinic scanner reads the patient's ticket. Manual lookup requires reception verification. Record server arrival time and lateness. A 10:30 booking scanned at 10:35 is five minutes late. No automatic cancellation. Early arrivals join the eligible queue at their service window. Default order: staff-approved priority, scheduled start, arrival time, stable ID. For numbered shifts use arrival order after priority.
Doctor states: off duty, available, consulting, break, operating, delayed. Only available doctors can call. Reserve one call at a time. Allow recall, defer with reason, manual no-show and audited reinstatement if space remains. Completing consultation releases the doctor unless on break or blocked. Separate the billing queue so payment never blocks the next call.
Public TV and audio use ticket and room only. Staff view shows arrival, delay and doctor state. Patient sees own status and number ahead. Present estimates as approximate and hide when data is insufficient.
Invoice uses snapshots of fees, discounts and payments. Print branded A4 or 80 mm. Do not record payment on print. Reprint without duplication. Reverse with reason instead of deleting settled records.

## Beyond the pilot
All specialties use configurable service catalogs and versioned templates. Introduce dental charts, pediatrics, eye measurements and specialty forms with practitioner review. Add surgeon, anesthesia team, equipment, room, preparation and cleanup time to surgery reservations. Block every conflicting calendar, including other clinics, without revealing details. Support release of clinician-authored records and documents only after review.
Later options: delegated family access, bilingual reminders by consent, local network continuity, kiosk, inventory, subscriptions and aggregate analytics. No automated diagnoses. Inpatient wards, full lab systems, payroll, insurance and paid integrations require separate discovery.
