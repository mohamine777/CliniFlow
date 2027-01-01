/* Run only in a disposable built copy with production-only dependencies,
   a freshly migrated local _test database without demo accounts, and synthetic SMTP capture. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
const app=process.env.TEST_DATABASE_URL;
assert(app,'Explicit local _test runtime URL required');
const u=new URL(app);
assert(['127.0.0.1','localhost','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test')&&u.username==='cliniflow_app');
const temp=mkdtempSync(path.join(tmpdir(),'cf-runtime-'));
const capture=path.join(temp,'mail.jsonl');writeFileSync(capture,'',{mode:0o600});
const env={...process.env,NODE_ENV:'production',DATABASE_URL:app,API_HOST:'127.0.0.1',API_PORT:'4022',WEB_ORIGIN:'https://clinic.example.test',TRUSTED_PROXY_IP:'127.0.0.2',SESSION_COOKIE_NAME:'__Host-cliniflow_session',CSRF_SECRET:randomBytes(32).toString('hex'),OTP_SECRET:randomBytes(32).toString('hex'),OTP_MODE:'live',GMAIL_USER:'synthetic@example.test',GMAIL_APP_PASSWORD:randomBytes(8).toString('hex'),REMINDERS_ENABLED:'false',AUDIT_MAIL_FILE:capture,NEXT_TELEMETRY_DISABLED:'1'};
for(const k of ['DATABASE_MIGRATION_URL','TEST_DATABASE_MIGRATION_URL','TEST_DATABASE_URL','TEST_CLOCK_ISO','DEMO_USER_PASSWORD','SEED_MODE','LOCAL_PG_PASSWORD'])delete env[k];
const children=[];
function launch(args){const p=spawn(process.execPath,args,{env,stdio:'ignore'});children.push(p);return p}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function get(p,url){
 for(let i=0;i<100;i++){
  if(p.exitCode!==null||p.signalCode!==null)throw Error('Runtime process exited');
  try{const r=await fetch(url);if(r.ok)return r}catch{/* Isolated service starting. */}
  await sleep(100);
 }
 throw Error('Runtime readiness failed');
}
try{
 const api=launch(['--import',path.resolve('tests/audit/mock-mail.mjs'),'apps/api/dist/main.js']);
 const web=launch(['node_modules/next/dist/bin/next','start','apps/web','-p','3022','-H','127.0.0.1']);
 assert.deepEqual(await (await get(api,'http://127.0.0.1:4022/api/v1/health/ready')).json(),{status:'ok'});
 for(const lang of ['ar','fr','en']){
  const r=await get(web,'http://127.0.0.1:3022/'+lang);const html=await r.text();
  assert(html.includes('CliniFlow'));assert.equal(r.headers.get('x-frame-options'),'DENY');
  assert(r.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"));
 }
 console.log('PROD-14 production-only dependency runtime: NestJS ready; Next.js AR/FR/EN pages and headers served');
}finally{
 for(const p of children)if(p.exitCode===null&&p.signalCode===null)p.kill('SIGTERM');
 for(const p of children){for(let i=0;i<100&&p.exitCode===null&&p.signalCode===null;i++)await sleep(50);if(p.exitCode===null&&p.signalCode===null)p.kill('SIGKILL')}
 rmSync(temp,{recursive:true,force:true});
}
