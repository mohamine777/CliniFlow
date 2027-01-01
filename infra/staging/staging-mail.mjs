// Staging-only transport. Never sends a real email. Refuses production/other DBs.
import { appendFileSync } from 'node:fs';
import nodemailer from 'nodemailer';

const url = new URL(process.env.DATABASE_URL ?? '');
const file = '/tmp/cliniflow-staging-mail/messages.jsonl';
if (process.env.NODE_ENV !== 'production' ||
    process.env.WEB_ORIGIN !== 'https://localhost:3443' ||
    process.env.STAGING_MAIL_FILE !== file ||
    process.env.GMAIL_USER !== 'synthetic@example.test' ||
    url.hostname !== 'db' || url.pathname !== '/cliniflow_staging') {
  throw Error('Staging mail refuses non-staging configuration');
}
nodemailer.createTransport = () => ({
  sendMail: async (message) => {
    const to = (Array.isArray(message.to) ? message.to : [message.to])
      .map(x => typeof x === 'string' ? x : x?.address);
    if (to.length !== 1 || !/^[a-z0-9._+-]+@example\.test$/i.test(to[0] ?? '')) {
      return { accepted: [], rejected: [] }; // never send even if network were available
    }
    const code = String(message.text ?? '').split('\n').find(line => /^\d{6}$/.test(line));
    if (!code) return { accepted: [], rejected: [] };
    appendFileSync(file, JSON.stringify({ to: to[0].toLowerCase(), code, at: Date.now() }) + '\n', { mode: 0o600 });
    return { accepted: to };
  }
});
