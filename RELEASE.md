# Release gates
This starter authorizes local synthetic development only. Assign an owner and record evidence, date and unresolved risks per item.

- [ ] Clinic managers validate lateness, cancellation, emergency escalation, service duration, refunds and languages. Practitioners approve clinical forms and workflow.
- [ ] Obtain qualified local review of applicable Algerian privacy and healthcare obligations, hosting and data transfers, patient rights, minors, retention, invoices, prescriptions and incident handling. Record decisions before collecting real data.
- [ ] Review role matrix for all endpoints, object storage, events and exports. Require staff MFA for live use. Test invite expiry, session revocation, tenant isolation and device unpairing.
- [ ] Keep secrets outside source control. Review dependency inventory, production configuration, encryption, logging redaction, rate limits, browser cache and scoped backups. Disable demo routes and data.
- [ ] Restore an encrypted backup into an isolated environment. Measure recovery time and verify record and invoice counts. Assign on-call contacts, downtime paper procedure, rollback and reconciliation plan.
- [ ] Test scanner hardware, thermal paper, Arabic print, large TV, silent mode and network loss. Validate queues under concurrent reception work. No double booking during reconnect.
- [ ] Rehearse a synthetic clinic day from opening through reconciliation. Obtain explicit approval for deployment target, budget, public listing and live data. Record sign-off separately.

## M7 decision • 2026-12-31 • LOCAL SYNTHETIC ONLY

Live release is blocked. Repository branch approval does not authorize deployment or patient data. Roles below are proposed owners. No named on-call contacts or clinical signatories have accepted responsibility yet.

| Gate | Owner | Evidence and outstanding work |
| --- | --- | --- |
| Clinic procedures | Clinic lead | No clinical sign-off. Validate all workflow and language decisions above at each site. |
| Privacy and patient rights | Privacy lead | No qualified local review yet. Do not collect real records. |
| Access | Security lead | PostgreSQL tests cover tenant isolation, suspended staff, activation rotation and clinical denial. Full role matrix, staff MFA, expiry and device review remain open. |
| Configuration | Engineering | API defaults to no-store, server-generated request IDs and no-referrer. Recheck proxy logs, dependencies, secrets, rate limits, production flags, external caches and storage before launch. |
| Recovery | Database operator | Disposable encrypted restore and checks passed below. Independent key custody, scheduled backups, retention, off-site storage, agreed recovery objectives and full-scale timing remain open. |
| Reception | Reception lead | Browser disconnect and single booking replay passed. Hardware, long outages, real printers, screen and concurrent reception drill remain open. |
| Launch | Product owner | No full supervised clinic day, approved hosting, budget, listing or real-data authorization. |

### Recovery evidence

Run npm.cmd run build then node infra/rehearse-restore.mjs from the repository root as a non-root user with PostgreSQL binaries on PATH or PG_BIN pointing at their directory. Requires tar, pgcrypto and btree_gist. Tested on Linux, Node 24.24 and PostgreSQL 19 beta. The script accepts no database path or URL. It generates a temporary cluster, synthetic password and invoice fixture, stops it cleanly, seals the compressed cold image with AES-256-GCM, authenticates it before extracting into another directory, starts the copy and compares counts and the linked invoice total. It removes the disposable data and discards the in-memory key. This is a drill, not persistent backup infrastructure.

| Check | Source | Restored |
| --- | ---: | ---: |
| Patients | 5 | 5 |
| Appointments | 2 | 2 |
| Reservations | 4 | 4 |
| Invoices and lines | 1 + 1 | 1 + 1 |
| Net invoice centimes | 250000 | 250000 |
| Migrations | 11 | 11 |

Measured 496 ms from encrypted read through verification. No production RTO or RPO inferred. Never restore over the only copy. For a future incident, freeze writes, preserve the source, restore to an isolated compatible instance, validate integrity and access restrictions, reconcile intervening transactions and obtain two-person approval before routing traffic.

### Outage and rollback

1. Reception records the outage time, locks unattended devices and pauses digital intake. Escalate urgent cases to the clinic's designated clinician under its approved procedure. Never rely on the queue for emergency triage.
2. In the rehearsal use numbered paper slips with a synthetic reference, appointment time, action and operator initials only. Keep the register locked. Do not photograph it or display patient details. Record uncertain payments separately and avoid repeat charges.
3. After connectivity returns, verify API and database health, current identity, clinic, live queue, visits and payment ledger. Confirm uncertain actions before retry. Reuse the original booking key only for an identical request. Never assume a browser reload preserves it. No offline write queue exists.
4. Two staff members reconcile every slip against tickets, invoices and receipts, record exceptions, resolve discrepancies and sign totals before normal intake. Escalate unmatched events. Secure records according to an approved retention procedure.
5. For a code regression pause writes and roll back to f4901cb154f068918537e167188de25d984a6cb3, rebuild and restart. No M7 database migration is needed. Verify health, account isolation and booking counts before resuming. Do not reset or reseed a shared database.

### Separate sign-off required

Record date, build SHA, target, scope, budget, risk exceptions, approver identity and incident contacts in a separate approval record. No approval is recorded here.
