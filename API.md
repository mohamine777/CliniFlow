# HTTP contract • /api/v1
JSON, ISO 8601 offsets, opaque IDs. Staff routes below prefixed C = /clinics/{clinicId}. Require verified membership and resource ownership. Never take the acting user from request JSON. Use Idempotency-Key on booking, actions, payments and invitations. Return 401 unauthenticated, 403 denied action, 404 hidden object, 409 conflict, 422 invalid input, 429 throttled. Error envelope {"code":"SLOT_TAKEN","requestId":"demo-17"}.

|Method and route|Access and result|
|---|---|
|POST /sessions, DELETE /sessions/current|Sign in or revoke. Local demo users provisioned only in development.|
|GET /directory?wilaya=&specialty=&date=&cursor=|Published affiliations and earliest availability.|
|GET /affiliations/{id}/slots?date=|Public bookable slot IDs, times, fees and zone only.|
|POST /me/bookings|Patient. Resolve clinic from offered slot. Link only verified self file or create a pending local registration for reception review.|
|GET /me/bookings/{id}|Owner. Time, room, status, ticket reference and number ahead.|
|POST /me/bookings/{id}/cancel or /reschedule|Owner. Check revision, start time and availability.|
|POST C/invitations, POST /activations|Admin invites staff. Reception limited to patient activation. Single-use proof.|
|POST C/patients, POST C/bookings|Staff lookup first. Return local record or paper booking.|
|PUT C/me/shifts/{id}|Doctor or scheduler. Validate exceptions and return impacted visits before applying.|
|POST C/tickets/{id}/reissue|Verified owner or reception. Rotate token. Never place token in URL.|
|POST C/check-ins|Paired scanner sends token in body. Staff may use verified manual reference.|
|POST C/queue/next|Doctor. Atomically claim eligible visit and emit public call.|
|POST C/visits/{id}/actions|Authorized staff action: recall, defer, start, complete, no_show, priority_review. Clinical actions restricted to care team.|
|GET C/display/snapshot|Paired screen. Only number, room, sequence, public status.|
|POST C/encounters, POST C/surgeries|Authorized clinician only. Validate care grants and resource occupancy.|
|POST C/invoices, POST C/invoices/{id}/payments|Billing staff. Compute totals on server. Reject overpayment and replay safely.|

## Example MVP exchange
POST /me/bookings with {"slotId":"slot-demo-1030","serviceId":"svc-cardio"} uses symbolic seed IDs here. Return 201 with {"id":"visit-24","status":"confirmed","start":"2027-01-05T10:30:00+01:00","ticketNumber":"C-024"}. A competing user gets SLOT_TAKEN and fresh alternatives. Ticket issuance is a separate authenticated action in M2.
## Transitions
confirmed → waiting → called → consulting → completed. Arrival timestamp and waiting insertion are atomic. called → waiting on defer. confirmed → canceled or no_show. Rescheduling closes the former booking as moved. Payment state is independent: draft → issued → partial → paid, with linked reversals.
## Events
Public queue.called payload example {"sequence":41,"number":"C-024","room":"04","status":"called"}. Private booking.changed and doctor.state_changed are separately authorized. Never send a full visit object to the display.

## Implemented M3 endpoints
- GET C/queue returns doctor states and role-scoped visits. POST C/queue/state accepts state available, off, delayed, break or operating. Consulting is derived from the active visit. POST C/queue/next takes expected (head visit UUID). Changed heads and competing claims return 409.
- POST C/visits/{id}/actions takes revision and action. Options are recall, start, complete, approve, decline, defer, no_show and reinstate. The last five require reason. Queue actions check revision or expected head instead of caching responses by Idempotency-Key. Refresh after conflicts.
- GET /me/queue/{id} returns status, priority and ahead (nullable). POST /me/queue/{id}/request accepts an empty object from the linked patient.
- POST C/display/pair takes a boolean revoke. With false, the administrator receives clinic UUID and an opaque key separated by a dot. Send only the key in X-Screen-Key on GET C/display/snapshot, without staff cookies. Response is an array of current public calls, newest sequence first. The screen polls two seconds after each response, clears on failure and suppresses speech on first connection or recovery.

## M4 billing contract
All endpoints require active clinic membership as secretary or clinic_admin. Writes require CSRF and Idempotency-Key. An identical replay for the same clinic, action, actor and key returns the original result. A changed body conflicts. Refresh the invoice after retrying. Amounts are integer DZD centimes.
- GET C/billing?day=YYYY-MM-DD lists completed unbilled visits, open invoices and invoices issued or paid/reversed on the selected day. Defaults to the clinic day.
- POST C/invoices accepts appointmentId and optional discount. Nonzero discounts require admin and reason. Only one invoice per completed visit. Server snapshots the booking fee, multilingual service, clinic and patient details.
- GET C/invoices/{id} returns a read-only statement. Status derives from balance and paid. Printing is a client action.
- POST C/invoices/{id}/payments takes method (cash, card or transfer), amount and expectedBalance. A stale balance or excess payment returns 409. No bank data.
- POST C/invoices/{id}/reversals is admin-only. Supply paymentId and reason to offset the entire original payment exactly once.
- GET C/reports/daily?day=YYYY-MM-DD is admin-only. Uses a half-open clinic-local calendar day. Returns invoice count, gross, discounts, billed, received, reversed, net, outstanding at day end, payment method breakdown and activity with actor and time.

## M5 clinical simulation
- GET C/encounters lists assigned consulting/completed visits. GET C/encounters/{visit} returns permitted same-patient history in that clinic, eligible resources and selected visit surgery blocks. Suspended or unrelated staff have no chart grant.
- POST C/encounters accepts visit, previous (0 for initial), reason for amendments and draft. Kinds: note (history, observations, assessment, plan, optional specialty), summary (summary), prescription (medication, instructions, duration). Each save appends a version. Stale revisions conflict.
- POST C/encounters/{visit}/release accepts versionId and reviewed=true. Only the latest authored prescription or summary is eligible. POST C/encounters/{visit}/withdraw accepts document. GET /me/documents and GET /me/documents/{id} return current releases for the requesting self-linked patient. Private text is never returned by those endpoints.
- POST C/surgeries accepts visit, plan, start (ISO with offset), minutes, preparation and cleanup (minutes), theatre, anesthesia and equipment resource IDs. The surgeon is derived from the assigned appointment. A conflict rolls back the entire block. POST C/surgeries/{id}/cancel requires reason. All mutations require session and CSRF.

## M6 marketplace routes
Authenticated sessions and CSRF for mutations. Booking, rescheduling and claim require Idempotency-Key.
- GET/POST /clinic-requests lists authorized requests or submits name, wilaya, commune and address. POST /clinic-requests/{id}/review takes approve and reason. Only an active platform operator can review another user's pending application.
- GET /me/bookings/{id}/options lists same-service alternatives. POST /me/bookings/{id}/reschedule requires revision, slotId and serviceId. In a single transaction, retire the old appointment, release reservations, advance the former seat and create the replacement pointing to its predecessor. Failure rolls back all changes.
- GET /me/waitlist/slots?q= lists eligible occupied public times. POST /me/waitlist takes slotId and serviceId. POST /me/waitlist/{id}/claim or /leave acts on the caller's entry. Slot locks serialize allocation. Offers expire at the earlier of ten minutes or start time. The worker and authenticated refresh advance eligible entries.
- GET /me/updates returns the current user's offers, reminder preference, due reminders and accepted schedule shares. POST /me/reminders takes enabled. POST /me/family takes identifier and consent=true. POST /me/family/{id} with accept=true accepts a pending invitation within 24 hours. Either party may revoke via accept=false. Family sharing creates no patient link.
- GET C/analytics?days=30 returns daily counts for clinic admins, 1 to 90 days. Shift creation accepts mode timed_slot, numbered_shift or hybrid.

## Account updates after M6

- POST /api/v1/signup accepts only name, identifier, password and locale. Creates a patient identity without staff rights. POST /sessions separately to authenticate.
- Clinic admin only, POST /api/v1/clinics/:clinic/doctors with name, identifier, specialty and fee (integer centimes). Returns membership id and a single-use code valid for 24 hours, redeemed at /api/v1/activations with the assigned identifier and a password.
- POST /api/v1/clinics/:clinic/doctors/:membershipId accepts action reissue (pending only), edit (include name, specialty, serviceId and fee), or remove. Removal archives clinic membership, unpublishes the affiliation and closes future shifts. Outstanding visits and active future surgical reservations must be resolved first. Other clinic identities and medical records are retained.
