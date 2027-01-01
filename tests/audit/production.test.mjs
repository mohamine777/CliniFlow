import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes,randomUUID,createHmac} from 'node:crypto';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import pg from 'pg';
import {parseAppEnv} from '../../apps/api/dist/env.js';
import {runMigrations,runSeed,resetTestDatabase} from '../../packages/db/dist/index.js';
import {parseClinicInput,provisionClinic} from '../../packages/db/dist/provision-clinic.js';

const owner=process.env.TEST_DATABASE_MIGRATION_URL,appUrl=process.env.TEST_DATABASE_URL;
const origin='https://cliniflow.example.test',apiPort=4012,secret=randomBytes(32).toString('hex');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function prodEnv(extra={}){
 const env={...process.env,NODE_ENV:'production',DATABASE_URL:appUrl,API_PORT:String(apiPort),API_HOST:'127.0.0.1',WEB_ORIGIN:origin,
 TRUSTED_PROXY_IP:'127.0.0.2',SESSION_COOKIE_NAME:'__Host-cliniflow_session',SESSION_TTL_HOURS:'12',CSRF_SECRET:secret,
 OTP_MODE:'live',OTP_SECRET:randomBytes(32).toString('hex'),GMAIL_USER:'synthetic@example.test',GMAIL_APP_PASSWORD:randomBytes(8).toString('hex'),REMINDERS_ENABLED:'false',DB_CONNECT_TIMEOUT_MS:'2000',DB_STATEMENT_TIMEOUT_MS:'5000'};
 for(const key of ['DATABASE_MIGRATION_URL','TEST_DATABASE_MIGRATION_URL','TEST_DATABASE_URL','DEMO_USER_PASSWORD','TEST_CLOCK_ISO','SEED_MODE','LOCAL_PG_PASSWORD'])delete env[key];
 return {...env,...extra};
}
function guard(){
 assert(owner&&appUrl,'Explicit disposable URLs required');
 const o=new URL(owner),a=new URL(appUrl);
 assert(['127.0.0.1','localhost','[::1]'].includes(o.hostname)&&o.hostname===a.hostname&&o.port===a.port&&o.pathname===a.pathname&&o.pathname.endsWith('_test')&&a.username==='cliniflow_app','Only matching local _test databases');
}
guard();
test('PROD-01: production configuration rejects HTTP, weak secrets, test settings, role and insecure cookie',()=>{
 const good=prodEnv();assert.equal(parseAppEnv(good).NODE_ENV,'production');
 const weakDbUrl=new URL(appUrl);weakDbUrl.password='short';
 const invalid=[
 {WEB_ORIGIN:'http://localhost:3000'}, {WEB_ORIGIN:origin+'/fr'}, {TRUSTED_PROXY_IP:'0.0.0.0'}, {TRUSTED_PROXY_IP:'true'},
 {SESSION_COOKIE_NAME:'cliniflow_session'},{SESSION_TTL_HOURS:'48'},{CSRF_SECRET:'too-short'},{OTP_SECRET:secret},
 {OTP_MODE:'capture'},{GMAIL_APP_PASSWORD:''},{DATABASE_MIGRATION_URL:owner},{DEMO_USER_PASSWORD:'synthetic'},{TEST_CLOCK_ISO:'2000-01-01'},
 {DATABASE_URL:owner},{DATABASE_URL:weakDbUrl.toString()},
 ];
 for(const patch of invalid)assert.throws(()=>parseAppEnv({...good,...patch}),/Invalid production configuration/);
 console.log('PROD-01 production environment shape: 15 invalid configurations refused');
});
test('PROD-02: seed/reset forbidden under NODE_ENV=production',async()=>{
 const old=process.env.NODE_ENV;process.env.NODE_ENV='production';
 try {
  await assert.rejects(runSeed(owner),/Refusing/);
  await assert.rejects(resetTestDatabase(owner,{seed:false}),/Refusing/);
 } finally { if(old===undefined) delete process.env.NODE_ENV;else process.env.NODE_ENV=old; }
 console.log('PROD-02 reset and demo seed refused before any database write');
});
function launch(extra={}){
 const p=spawn(process.execPath,['--import',path.resolve('tests/audit/mock-mail.mjs'),'apps/api/dist/main.js'],{env:prodEnv(extra),stdio:['ignore','pipe','pipe']});
 const chunks=[];p.stdout.on('data',c=>chunks.push(c.toString()));p.stderr.on('data',c=>chunks.push(c.toString()));
 return {p,logs:()=>chunks.join('')};
}
async function shutdown(p){
 if(!p||p.exitCode!==null||p.signalCode!==null)return;
 p.kill('SIGTERM');for(let i=0;i<100&&p.exitCode===null&&p.signalCode===null;i++)await delay(50);
 if(p.exitCode===null&&p.signalCode===null){p.kill('SIGKILL');throw Error('Graceful shutdown timeout')}
}
async function ready(p){
 for(let i=0;i<90;i++){
  if(p.exitCode!==null||p.signalCode!==null)throw Error('Production API exited before readiness');
  try{const r=await fetch('http://127.0.0.1:'+apiPort+'/api/v1/health/ready');if(r.ok)return}catch{/* Wait for synthetic service. */}
  await delay(100);
 }
 throw Error('Production API readiness timeout');
}

test('PROD-03–08: clean-schema production HTTPS gateway, readiness, proxy, cookies, OTP, clinic provisioning and safe logs',async()=>{
 const db=new pg.Client({connectionString:owner});await db.connect();
 const temp=mkdtempSync(path.join(tmpdir(),'cf-prod-test-'));
 let proc,gateway;
 try{
  // Existing audit stage intentionally seeded deterministic synthetic fixtures.
  const rejected=launch();proc=rejected.p;
  for(let i=0;i<70&&proc.exitCode===null&&proc.signalCode===null;i++)await delay(100);
  assert.equal(proc.exitCode,1,'Production must refuse a demo-seeded database');
  assert(rejected.logs().includes('startup refused'));
  console.log('PROD-03 production startup rejected demo fixture DB');
  proc=undefined;

  // Recreate only this explicitly supplied local _test schema and run concurrent migrations.
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  const results=await Promise.all([runMigrations(owner),runMigrations(owner)]);
  assert.deepEqual(results.map(v=>v.length).sort((a,b)=>a-b),[0,18]);
  assert.equal((await db.query('SELECT count(*)::int n FROM schema_migrations')).rows[0].n,18);
  assert.equal((await db.query('SELECT count(*)::int n FROM users')).rows[0].n,0);
  const app=new pg.Client({connectionString:appUrl});await app.connect();
  try{
   await assert.rejects(app.query("DELETE FROM schema_migrations WHERE name='0017_production_readiness.sql'"),e=>e.code==='42501');
   await assert.rejects(app.query('CREATE TABLE public.audit_probe(id int)'),e=>e.code==='42501');
  }finally{await app.end()}
  console.log('PROD-04 concurrent migrations serialized; 18 applied, no seed, ledger/schema writes denied to runtime');

  const cert=path.join(temp,'cert.pem'),key=path.join(temp,'key.pem');
  const ssl=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
  assert.equal(ssl.status,0,'OpenSSL is required for the isolated HTTPS test');
  const mail=path.join(temp,'mail.jsonl');writeFileSync(mail,'',{mode:0o600});
  const server=launch({AUDIT_MAIL_FILE:mail});proc=server.p;
  await ready(proc);
  const certBytes=readFileSync(cert);
  // Real TLS, local ephemeral test cert; exact trusted source 127.0.0.2.
  // This fixture models the ingress contract, not an execution of the Nginx image.
  gateway=https.createServer({cert:certBytes,key:readFileSync(key)},(req,res)=>{
   const headers={...req.headers,'x-forwarded-for':req.socket.remoteAddress,'x-forwarded-proto':'https','x-forwarded-host':new URL(origin).host,host:new URL(origin).host};
   delete headers.forwarded;delete headers['x-real-ip'];
   const up=http.request({hostname:'127.0.0.1',port:apiPort,path:req.url,method:req.method,headers,localAddress:'127.0.0.2'},out=>{
    res.writeHead(out.statusCode,out.headers);out.pipe(res);
   });
   up.on('error',()=>{res.writeHead(502);res.end()});req.pipe(up);
  });
  await new Promise((resolve,reject)=>{gateway.once('error',reject);gateway.listen(0,'127.0.0.1',resolve)});
  const port=gateway.address().port;
  const call=(endpoint,{body,headers={},method=body?'POST':'GET',source='127.0.0.3'}={})=>new Promise((resolve,reject)=>{
   const serialized=body===undefined?undefined:JSON.stringify(body);
   const r=https.request({hostname:'127.0.0.1',port,ca:certBytes,path:'/api/v1/'+endpoint,method,localAddress:source,
    headers:{...(serialized?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(serialized)}:{}),...headers}},response=>{
    const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>{let data={};try{data=JSON.parse(Buffer.concat(chunks).toString())}catch{/* Empty error response. */}resolve({status:response.statusCode,headers:response.headers,data})});
   });r.on('error',reject);r.end(serialized);
  });
  const direct=await fetch('http://127.0.0.1:'+apiPort+'/api/v1/sessions',{method:'POST',headers:{'Content-Type':'application/json','X-Forwarded-For':'192.0.2.45','X-Forwarded-Host':new URL(origin).host,'X-Forwarded-Proto':'https'},body:JSON.stringify({identifier:'admin@example.test',password:randomUUID()})});
  assert.equal(direct.status,403);
  const health=await call('health');assert.equal(health.status,200);assert.deepEqual(health.data,{status:'ok',service:'cliniflow-api'});
  assert.match(health.headers['cache-control'],/no-store/);assert.equal(health.headers['x-content-type-options'],'nosniff');
  assert.equal(health.headers['x-frame-options'],'DENY');assert.equal(health.headers['referrer-policy'],'no-referrer');
  assert.equal(health.headers['x-powered-by'],undefined);
  // Readiness must fail on missing schema while liveness stays up. Drawback of DB failure simulated by ledger missing.
  const mark=(await db.query("DELETE FROM schema_migrations WHERE name='0017_production_readiness.sql' RETURNING applied_at")).rows[0];
  try {assert.equal((await call('health/ready')).status,503);assert.equal((await call('health/live')).status,200)}
  finally {await db.query("INSERT INTO schema_migrations(name,applied_at) VALUES('0017_production_readiness.sql',$1)",[mark.applied_at])}
  assert.equal((await call('health/ready')).status,200);
  console.log('PROD-05 direct spoof blocked; sanitized production health; no-store/security headers; readiness 503 on absent schema, liveness 200, recovery 200');

  const wrong=source=>call('sessions',{source,body:{identifier:randomUUID()+'@example.test',password:randomUUID()},headers:{'X-Forwarded-For':'192.0.2.99'}});
  assert.equal((await wrong('127.0.0.3')).status,401);assert.equal((await wrong('127.0.0.4')).status,401);
  const hmac=v=>createHmac('sha256',secret).update(JSON.stringify(['password-login-v1','source',v])).digest('hex');
  const rows=(await db.query("SELECT bucket,hits FROM login_throttle WHERE scope='source' ORDER BY bucket")).rows;
  assert.deepEqual(rows.map(x=>x.bucket),['127.0.0.3','127.0.0.4'].map(hmac).sort());assert(rows.every(x=>x.hits===1));
  console.log('PROD-06 separate real peer-source budgets behind trusted TLS test gateway; spoofed header ignored');

  const email=randomUUID()+'@example.test',password=randomBytes(20).toString('hex'),phone='0699123456';
  const otp=await call('sessions/otp',{body:{contact:email,locale:'ar',purpose:'register'},headers:{origin}});
  assert.equal(otp.status,202);
  const message=JSON.parse(readFileSync(mail,'utf8').trim().split('\n').at(-1));assert.equal(message.to[0].address,email);
  const code=message.text.match(/\b\d{6}\b/)[0];
  const signup=await call('sessions/register',{body:{contact:email,phone,password,code,displayName:'Synthetic New Administrator',preferredLocale:'ar'},headers:{origin}});
  assert.equal(signup.status,201);
  const rawCookie=signup.headers['set-cookie'][0],cookie=rawCookie.split(';')[0];assert.match(rawCookie,/^__Host-cliniflow_session=/);assert.match(rawCookie,/; Secure/i);assert.match(rawCookie,/; HttpOnly/i);assert.match(rawCookie,/; SameSite=Lax/i);assert.match(rawCookie,/; Path=\//i);assert.doesNotMatch(rawCookie,/; Domain=/i);
  const current=await call('sessions/current',{headers:{cookie}});assert.equal(current.status,200);assert.equal(current.data.memberships.length,0);
  const attack=await call('sessions/current',{method:'DELETE',headers:{cookie,origin:'https://example.invalid','x-csrf-token':signup.data.csrfToken,'sec-fetch-site':'cross-site'}});
  assert.equal(attack.status,403);
  assert.equal((await call('sessions/current',{headers:{cookie}})).status,200);
  console.log('PROD-07 OTP signup via mock Gmail and actual TLS; __Host/Secure/HttpOnly/SameSite cookie; hostile-origin mutation denied');

  const input=parseClinicInput({slug:'synthetic-clinic',name:'Synthetic Clinic',wilaya:'16',commune:'Synthetic commune',address:'Synthetic address',adminEmail:email,roomCode:'01',roomLabel:'Consultation 01',publish:true,confirm:'APPROVE_NEW_CLINIC'});
  assert.throws(()=>parseClinicInput({...input,confirm:'no'}));
  await assert.rejects(provisionClinic(appUrl,input));
  await assert.rejects(provisionClinic(owner,{...input,adminEmail:'unverified@example.test'}));
  const {clinicId,membershipId}=await provisionClinic(owner,input);
  await assert.rejects(provisionClinic(owner,input));
  assert.equal((await db.query('SELECT publication_status FROM clinics WHERE id=$1',[clinicId])).rows[0].publication_status,'published');
  assert.equal((await db.query("SELECT count(*)::int n FROM membership_roles WHERE membership_id=$1 AND role='clinic_admin'",[membershipId])).rows[0].n,1);
  assert.equal((await db.query("SELECT count(*)::int n FROM resources r JOIN rooms rm ON rm.id=r.owner_ref WHERE rm.clinic_id=$1 AND r.kind='room'",[clinicId])).rows[0].n,1);
  assert.equal((await db.query("SELECT count(*)::int n FROM audit_events WHERE clinic_id=$1 AND action='clinic.provisioned'",[clinicId])).rows[0].n,1);
  assert.equal((await call('sessions/current',{headers:{cookie}})).status,401);
  const session=await call('sessions',{body:{identifier:email,password},headers:{origin}});
  assert.equal(session.status,201);assert.equal(session.data.memberships[0].clinicId,clinicId);assert.deepEqual(session.data.memberships[0].roles,['clinic_admin']);
  const adminHeaders={cookie:session.headers['set-cookie'][0].split(';')[0],origin,'x-csrf-token':session.data.csrfToken};
  assert.equal((await call('clinics/'+clinicId+'/operations',{headers:adminHeaders})).status,200);
  const physician=await call('clinics/'+clinicId+'/doctors/create',{headers:adminHeaders,body:{name:'Synthetic Physician',email:randomUUID()+'@example.test',password:randomUUID(),locale:'ar',specialty:'pediatrics',fee:100000}});
  assert.equal(physician.status,201);
  console.log('PROD-08 verified user promoted by offline owner only, old session revoked, one approved clinic/room/resource/admin/audit, new doctor creation works');
  const marker=randomUUID();
  await call('unknown?marker='+marker);
  await delay(100);
  const logs=server.logs();
  assert(logs.includes('"event":"http_request"'));
  for(const confidential of [secret,password,email,rawCookie,cookie.split('=')[1],signup.data.csrfToken,marker,code])assert(!logs.includes(confidential),'Unexpected sensitive value in logs');
  console.log('PROD-09 structured HTTP monitoring without password, tokens, email or query values');
  await shutdown(proc);proc=undefined;
  console.log('PROD-10 graceful production shutdown completed');
 }finally{
  if(gateway)await new Promise(resolve=>gateway.close(resolve));
  await shutdown(proc);await db.end();rmSync(temp,{recursive:true,force:true});
 }
});
