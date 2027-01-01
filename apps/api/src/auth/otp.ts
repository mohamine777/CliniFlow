import {
  createHmac,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import nodemailer from 'nodemailer';
import type { PoolClient } from 'pg';
import type { Locale } from '@cliniflow/contracts';
import { ApiException } from '../common/api-error.js';
import type { DbService } from '../db/db.service.js';

type Purpose = 'register' | 'reset' | 'verify';
const unavailable = () => new ApiException(503, 'INTERNAL_ERROR');
const limited = () => new ApiException(429, 'RATE_LIMITED');
const env = process.env;
function mac(...values: string[]) {
  const key = env.OTP_SECRET;
  if (!key || key.length < 32) throw unavailable();
  return createHmac('sha256', key).update(JSON.stringify(values)).digest('hex');
}
export function channel(email: boolean) {
  if (email && env.OTP_MODE === 'live' && env.GMAIL_USER?.trim() &&
      env.GMAIL_APP_PASSWORD?.replace(/\s/g,'').length === 16) return 'live';
  throw unavailable();
}
async function deliver(
  to: string,
  purpose: Purpose,
  locale: Locale,
  code: string,
) {
  const title =
    purpose !== 'reset'
      ? {
          ar: 'تأكيد الحساب',
          fr: 'Confirmation du compte',
          en: 'Verify your account',
        }[locale]
      : {
          ar: 'تغيير كلمة المرور',
          fr: 'Réinitialisation du mot de passe',
          en: 'Reset your password',
        }[locale];
  const text =
    'CliniFlow · ' +
    title +
    '\n' +
    code +
    '\n' +
    {
      ar: 'صالح لمدة 5 دقائق. لا تشاركه مع أحد.',
      fr: 'Valable 5 minutes. Ne le partagez pas.',
      en: 'Valid for 5 minutes. Do not share this code.',
    }[locale];
  const user = env.GMAIL_USER!.trim();
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: {user, pass: env.GMAIL_APP_PASSWORD!.replace(/\s/g, '')},
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  const instruction = {
    ar: 'أدخل هذا الرمز في كليني فلو لإكمال طلبك.',
    fr: 'Saisissez ce code dans CliniFlow pour continuer.',
    en: 'Enter this code in CliniFlow to continue.',
  }[locale];
  const note = text.split('\n').at(-1);
  const html = `<div lang="${locale}" dir="${locale==='ar'?'rtl':'ltr'}" style="background:#f1f6ff;padding:24px;font:16px Arial;color:#132c50">
    <div style="max-width:460px;margin:auto;background:white;padding:24px;border-radius:16px">
    <strong style="color:#145dd6;font-size:22px">CliniFlow</strong>
    <h2>${title}</h2><p>${instruction}</p>
    <p dir="ltr" style="text-align:center;background:#eff6ff;color:#144abb;font-size:32px;letter-spacing:6px;padding:18px">${code}</p>
    <p>${note}</p></div></div>`;
  const info = await transport.sendMail({
    from: {name:'CliniFlow',address:user}, to: [{name:'',address:to}],
    subject:'CliniFlow · '+title, text, html,
  });
  if (!info.accepted.length) throw unavailable();
}
async function throttle(
  c: PoolClient,
  key: string,
  limit: number,
  delay: number,
) {
  const r = await c.query(
    `INSERT INTO auth_throttle AS t(bucket) VALUES($1)
 ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN t.window_start<now()-interval '1 hour' THEN 1 ELSE t.hits+1 END,
 window_start=CASE WHEN t.window_start<now()-interval '1 hour' THEN now() ELSE t.window_start END,last_hit=now()
 WHERE t.last_hit<=now()-$3*interval '1 second' AND (t.hits<$2 OR t.window_start<now()-interval '1 hour') RETURNING hits`,
    [key, limit, delay],
  );
  if (!r.rowCount) throw limited();
}
export async function issue(
  db: DbService,
  contact: string,
  purpose: Purpose,
  locale: Locale,
  ip: string,
  expectedUserId?: string,
) {
  const mode = channel(contact.includes('@')),
    target = mac('gmail-v1',mode, contact),
    nonce = randomUUID(),
    code = String(randomInt(1000000)).padStart(6, '0');
  const eligible = await db.withTx({ roleContext: 'auth' }, async (c) => {
    await c.query(
      "DELETE FROM auth_throttle WHERE last_hit<now()-interval '2 hours'",
    );
    await c.query('DELETE FROM auth_challenges WHERE expires_at<now()');
    await throttle(c, mac('ip', ip), 60, 0);
    await throttle(c, mac('send', target, purpose), 5, 60);
    const user = (
      await c.query(
        'SELECT id,status,contact_verified_at,verification_channel FROM users WHERE verified_identifier=$1',
        [contact],
      )
    ).rows[0];
    const ok =
      purpose === 'register'
        ? !user
        : purpose === 'verify'
        ? !!(expectedUserId && user?.id===expectedUserId && user.status==='active' && !(user.contact_verified_at && user.verification_channel===mode))
        : !!(
            user?.status === 'active' &&
            user.contact_verified_at &&
            user.verification_channel === mode
          );
    await c.query(
      `INSERT INTO auth_challenges(target,purpose,nonce,proof,expires_at,user_id) VALUES($1,$2,$3,$4,clock_timestamp()+interval '5 minutes',$5)
 ON CONFLICT(target,purpose) DO UPDATE SET nonce=excluded.nonce,proof=excluded.proof,attempts=0,expires_at=excluded.expires_at,user_id=excluded.user_id`,
      [
        target,
        purpose,
        nonce,
        ok ? mac(target, purpose, nonce, code) : mac(randomUUID()),
        user?.id ?? null,
      ],
    );
    return ok;
  });
  if (purpose==='verify'&&!eligible) throw new ApiException(409,'REVISION_CONFLICT');
  if (eligible) {
    try {
      await deliver(contact, purpose, locale, code);
    } catch {
      await db.withTx({ roleContext: 'auth' }, async (c) => {
        await c.query('DELETE FROM auth_challenges WHERE nonce=$1', [nonce]);
      });
      throw unavailable();
    }
  }
  return { accepted: true };
}
// Invalid attempts must commit, so return false and raise the HTTP error outside the transaction.
export async function consume(
  c: PoolClient,
  contact: string,
  purpose: Purpose,
  code: string,
) {
  const target = mac('gmail-v1',channel(contact.includes('@')), contact);
  const row = (
    await c.query(
      `UPDATE auth_challenges SET attempts=attempts+1 WHERE target=$1 AND purpose=$2 AND attempts<5 AND expires_at>clock_timestamp() RETURNING nonce,proof,user_id`,
      [target, purpose],
    )
  ).rows[0];
  if (
    !row ||
    !timingSafeEqual(
      Buffer.from(row.proof),
      Buffer.from(mac(target, purpose, row.nonce, code)),
    )
  )
    return false;
  await c.query('DELETE FROM auth_challenges WHERE target=$1 AND purpose=$2', [
    target,
    purpose,
  ]);
  return { id: row.user_id as string | null };
}
