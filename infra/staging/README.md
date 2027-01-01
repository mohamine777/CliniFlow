# CliniFlow — Private Docker Staging on Windows (0017 Emerald)
This is a separate **synthetic-only** environment. It does not use or modify the existing development folder, PostgreSQL on 5439, or frontend on 3000. Do not use real names, emails, medical records, Gmail credentials or actual clinic data. Do not expose port 3443 with a tunnel or port-forwarding, and do not use the staging mail hook in production.

## Start
1. Open Docker Desktop and wait until its updated Linux engine (28+) is running. Ensure Docker Compose v2, local Node.js 24 and OpenSSL are available. Git for Windows includes OpenSSL in its usual installation directory. Internet access is needed to download container images and npm dependencies on first build; no paid service is required. The package does not download anything until you explicitly run start.
2. Extract the complete staging archive into a NEW private directory (e.g. `C:\my_prog\CliniFlow-Staging\CliniFlow`). Do not copy your existing `.env`. From that directory:
   ```powershell
   node infra\staging\staging.mjs start
   ```
3. First build may take several minutes. The helper generates separate random secrets and a 30-day localhost TLS certificate in gitignored `infra/staging/.local`, checks Compose's actual configuration, builds and starts the isolated project, then checks HTTPS with the exact local certificate, readiness/liveness, AR/FR/EN and rejection of an incorrect Host. It does not install a trust certificate automatically. A PASS line is required before claiming deployment succeeded.
4. Open https://localhost:3443/fr (or /ar or /en). The localhost certificate is self-signed, so your browser may report that it is untrusted. If you want to trust it for this local rehearsal, first compare its hash with the SHA-256 fingerprint printed by the helper:
   ```powershell
   certutil -hashfile ".\infra\staging\.local\localhost.cer" SHA256
   ```
   Only if they match and you approve this local computer trust change, import that single local certificate into your **CurrentUser** Root store:
   ```powershell
   Import-Certificate -FilePath ".\infra\staging\.local\localhost.cer" -CertStoreLocation "Cert:\CurrentUser\Root"
   ```
   Never disable certificate validation globally. This certificate is for localhost only and must not be used for a public domain. To remove trust later, get the exact thumbprint of this certificate and remove precisely its entry in CurrentUser Root; do not remove unrelated certificates. When expired, stop staging and explicitly replace the local certificate/key pair (and remove old trust); do not delete .env.staging or DB volume.

## Synthetic end-to-end rehearsal
The database initially contains an empty migrated system. No seeded users, shared passwords, doctors or real data exist. Register with `admin@example.test`, a fictional name/phone number and your own temporary test password. When the site prompts for the email code, get it privately from your terminal:
```powershell
node infra\staging\staging.mjs otp admin@example.test
```
The hook captures only a synthetic six-digit code for a recipient under example.test, in an ephemeral restricted API tmpfs (lost on container restart). The code is never sent by Gmail. Do not paste it into chat. After verification and signup, use:
```powershell
node infra\staging\staging.mjs provision admin@example.test
```
This calls the existing offline owner-only provisioning command with fictional clinic data, creating one published clinic inside the *private* staging system. Sign out and sign in again; visit /fr/admin. The promotion requires a newly verified, unassigned account and will fail if it is already linked. The existing application's normal admin functions create doctors and secretaries; create a separate synthetic patient account via signup and another synthetic email OTP, then test schedules, appointments, QR, consultation and billing.

## Inspect / stop
```powershell
node infra\staging\staging.mjs status
node infra\staging\staging.mjs smoke
node infra\staging\staging.mjs stop
```
Stop preserves the isolated pgdata volume and credentials. Restart with start. No command in this helper removes volumes, resets the database, starts a tunnel, creates a Cloudflare resource, or changes your production/development environment. Only the gateway publishes 127.0.0.1:3443; database, API and web ports are not published. The API and web networks are internal, with no SMTP egress. Use a recent Engine and keep the host private/firewalled; Docker administrators still have full host access. If Docker has a subnet conflict, resolve it explicitly before changing subnet and trusted proxy together. If first build fails, share only sanitized error text and status, not .env, credentials, codes, raw Compose config or DB dumps.

## Evidence and limits
The previous 0017 application and original 18 SQL migrations are byte-identical; the previous full local audit passed 20/20 command groups, but is NOT a test of this Docker deployment. Only the staging manifest, syntax, isolated TLS certificate/secret generation, mock mail behavior and static topology were validated in the assistant's environment. Docker Desktop is on the user's Windows computer; no Docker executable is available here. Running the Windows helper, image download, Nginx config/runtime, actual deployment and browser workflows are pending. Record the real smoke output once run. Do not interpret current evidence as clinical or public readiness. No Cloudflare domain or tunnel is configured. Do not publish this staging mode remotely; a future external environment must have its own access protection, real validated TLS, a suitable server, verified egress and no mock mail.
