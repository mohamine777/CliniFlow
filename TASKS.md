# Delivery backlog
Check a box only after implementation, verification and documentation. Run earlier suites after every change. Each row is a separate reviewable increment.

- [x] M0 • Local foundation. Inspect repo. Scaffold npm workspaces, strict TS, Nest health endpoint, Next shell, environment validation, isolated Postgres Compose, migrations, seed reset limited to test DB, session login/logout and scoped roles. Write RUN.md with PowerShell commands. Verify T01 and T02.
- [x] M1 • Marketplace. Seed two independent clinics and a shared practitioner. Build translated search, published profile, morning availability, authenticated confirmation, persistent My visits and cancellation. Enforce transactional capacity and shared doctor occupancy. Test T03–T06 and T15. Stop here on first invocation. No public deployment.
- [x] M2 • Staff operations. Admin invites and suspension, receptionist file search, walk-in, patient activation, schedule editor with breaks, exceptions and capacity. Paper + QR ticket and scanner with manual fallback. Test T07–T09.
- [x] M3 • Live clinic. Waiting queue, priority review, doctor controls, paired TV, audio and reconnect. Test T10–T11. Demonstrate the full 10:30 scenario.
- [x] M4 • Billing. Price snapshots, payments, reversals, daily totals, activity log and print. Test T12. Pilot demo ends here.
- [x] M5 • Clinical expansion (synthetic pilot). Care grants, versioned notes, documents, specialty templates and surgery resource reservations. Test T13–T14. Require clinical review before use.
- [x] M6 • Marketplace operations. Clinic publication review, shift/hybrid modes, atomic rescheduling, opt-in waitlist, reminders, family delegation, aggregate metrics. Test T16 and role revocation.
- [x] M7 • Local synthetic offline, privacy and encrypted restore rehearsals. See RELEASE.md for measured results.
- [ ] Live release blocked pending all remaining RELEASE.md gates and separate approval.

## Suggested scripts to implement
npm run dev, db:migrate, db:seed, lint, typecheck, test, test:e2e, build. Document exact commands and ports. Use synthetic accounts with locally generated credentials. Before leaving any milestone, state what a person can actually click and what is still unavailable.
