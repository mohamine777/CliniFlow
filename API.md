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

## Security follow-up (0015–0016)
- `POST /api/v1/sessions`: account limit 8 attempts per 15 minutes (successful login clears the account counter), source limit 120 password login requests per 15 minutes. A denied request returns HTTP 429 with `RATE_LIMITED` and `Retry-After: 900`; it never issues a session cookie. Email and phone aliases of the same account use one account key. Unknown identifiers are also limited. Counters are persisted in `login_throttle` (keyed digest, scope, hits, window), accessible only in the auth database context. Connection source is not inferred from untrusted forwarding headers.
- Login page's `next` accepts only same-locale `/visits`, `/admin`, or `/affiliations/<UUID>` paths; optional query and fragment retained. Any other path falls back to the signed-in role's workspace. These navigation checks do not grant API permissions.
- `POST /api/v1/clinics/:clinicId/doctors/delete`: active clinic admin only, CSRF, admin password, exact doctor name, `permanent:true`. Returns 201 when an eligible account is deleted, 409 for conflicting references or non-eligible accounts. Login credentials, sessions, OTP challenges, personal profile/photo and memberships are removed. Historical practitioner identity, appointments, invoices, published records and audit events stay intact; the affiliation, services and resource are retired and no longer public. Shared clinic/role accounts and outstanding clinical work deliberately block deletion.
