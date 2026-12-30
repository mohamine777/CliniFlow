# Acceptance tests
Run each scenario with a clean synthetic fixture. Map demo aliases to stable UUIDs. Seed existing visits for unrelated synthetic people. Freeze the clock in tests only. For manual demo shift dates relative to today. Never expose a clock override in production.

|ID|Action|Expected observation|
|---|---|---|
|T01|Migrate empty test DB, seed twice, sign in and log out.|No duplicate rows. Health succeeds. Revoked cookie fails.|
|T02|Admin A requests B's private patient by ID, then repeats after a B session reuses the same pooled connection.|Neither response reveals existence or content. Operator has no clinical grant.|
|T03|Filter Tissemsilt and cardiology on fixture day. Temporarily unpublish B.|A shows 10:30 only, 2,500 DZD. No break or afternoon slot. Hidden B absent from direct public profile too.|
|T04|Two different patients concurrently POST for the last seat using separate connections.|One 201, one 409, three occupied seats total. Winner sees confirmation after reload.|
|T05|Repeat winning request with same key, then cancel twice.|One booking and number. Exactly one slot reopens. Another user cannot cancel it.|
|T06|Create conflicting B session at 10:30 for D1 after A booking. Attempt booking there.|Overlap rejected or hidden without disclosing clinic A details. Adjacent times permitted.|
|T07|Admin invites secretary. Activate twice, suspend and retry using old session.|Second activation denied. Suspension blocks actions. Secretary cannot grant admin.|
|T08|Reception registers visitor without email, prints ticket and activates later. Try matching another person using same phone.|Original file retained with visit. No automatic merge. Expired activation fails.|
|T09|Issue C-024 at 10:30 appointment, scan at 10:35 twice, try B scanner and revoked QR.|One arrival, five minutes late, one queue entry. Wrong clinic and revoked token denied.|
|T10|Finish earlier visits. Two simultaneous next commands, then reconnect TV.|One active call to C-024 room 04. No names or notes in network payload. No duplicate audio.|
|T11|Doctor pauses, tries to call, resumes. Request priority as patient then as authorized clinician.|Pause blocks call. Only clinician can approve priority with reason and audit entry.|
|T12|Charge 250000 centimes, pay 100000 twice with one key, print twice, pay remainder.|150000 remaining after retry. One invoice, two distinct payments after settlement.|
|T13|Secretary requests note and file URL. Doctor amends note.|Access denied. Prior version retained. Patient sees released content only.|
|T14|Book surgery with team and cleanup time. Overlap one resource.|All conflicting allocations fail atomically. Unrelated team remains free.|
|T15|Switch AR, FR, EN on mobile and desktop. Complete keyboard booking.|Correct direction and stable ticket order. No overflow or hidden focus.|
|T16|Reschedule into taken seat, then let a waitlist offer expire.|Original booking retained. Only next eligible person can claim the new offer.|

Capture request codes, DB counts and rendered results. Replace test fixtures between cases. A passing mock cannot substitute for T02, T04 or T06.
