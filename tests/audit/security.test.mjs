import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import pg from 'pg';
import {DEMO_IDS as D} from '../../packages/db/dist/demo-ids.js';
const base=process.env.AUDIT_API_URL??'http://127.0.0.1:4000/api/v1/';
const db=new pg.Client({connectionString:process.env.DATABASE_MIGRATION_URL});
before(async()=>db.connect());after(async()=>db.end());
async function post(path,body,auth={}){
 const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...auth},body:JSON.stringify(body)});
 const data=await r.json();
 return {status:r.status,data,headers:r.headers,auth:{cookie:r.headers.get('set-cookie')?.split(';')[0],'x-csrf-token':data.csrfToken}};
}
const key=(scope,value)=>createHmac('sha256',process.env.CSRF_SECRET).update(JSON.stringify(['password-login-v1',scope,value])).digest('hex');
const countSessions=async uid=>(await db.query('SELECT count(*)::int AS n FROM sessions WHERE user_id=$1',[uid])).rows[0].n;
const wrong=(identifier,headers={})=>post('sessions',{identifier,password:randomUUID()},headers);
function denied(r,status){assert.equal(r.status,status);assert.equal(r.headers.has('set-cookie'),false);if(status===429)assert.equal(r.headers.get('retry-after'),'900')}
test('SEC-01a: parallel login failures share durable email/phone account budget; correct password locked, expiry and success reset',async()=>{
 const uid=D.users.patientOne, bucket=key('account','user:'+uid);
 await db.query("UPDATE users SET login_mobile='+213699123456',verified_mobile=NULL WHERE id=$1",[uid]);
 const initial=await countSessions(uid);
 const attempts=await Promise.all(Array.from({length:12},(_,i)=>wrong(i%2?'0699123456':'patientOne',{'X-Forwarded-For':'192.0.2.'+(i+1)})));
 const statuses=attempts.map(r=>r.status);
 console.log('SEC-01a concurrent alias HTTP statuses:',statuses.join(','));
 assert.equal(statuses.filter(n=>n===401).length,8);assert.equal(statuses.filter(n=>n===429).length,4);
 attempts.forEach(r=>denied(r,r.status));
 denied(await post('sessions',{identifier:'patientOne',password:process.env.DEMO_USER_PASSWORD}),429);
 assert.equal(await countSessions(uid),initial);
 assert.equal((await db.query('SELECT hits FROM login_throttle WHERE bucket=$1',[bucket])).rows[0].hits,8);
 await db.query("UPDATE login_throttle SET window_start=clock_timestamp()-interval '16 minutes' WHERE bucket=$1",[bucket]);
 assert.equal((await post('sessions',{identifier:'0699123456',password:process.env.DEMO_USER_PASSWORD})).status,201);
 denied(await wrong('patientOne'),401);
 assert.equal((await post('sessions',{identifier:'patientOne',password:process.env.DEMO_USER_PASSWORD})).status,201);
 assert.equal((await db.query('SELECT 1 FROM login_throttle WHERE bucket=$1',[bucket])).rowCount,0);
 console.log('SEC-01a no forbidden sessions, stored count=8, expiry and success reset verified');
});
test('SEC-01b: non-existent account also limited, canonical email shares budget',async()=>{
 const email=randomUUID()+'@example.test';
 for(let i=0;i<9;i++)denied(await wrong(i%2?email.toUpperCase():email),i<8?401:429);
 const row=(await db.query('SELECT hits FROM login_throttle WHERE bucket=$1',[key('account','unknown:'+email)])).rows[0];
 assert.equal(row.hits,8);
 console.log('SEC-01b unknown email case aliases: 8 x 401 then 429; no session');
});
test('SEC-02: physician cannot create shifts for a different physician; no DB change',async()=>{
 const login=await post('sessions',{identifier:'doctorD1',password:process.env.DEMO_USER_PASSWORD});assert.equal(login.status,201);
 const path='clinics/'+D.clinics.A+'/shifts',date='2027-01-12';
 const shift={affiliationId:D.affiliations.A_D2,roomId:D.rooms.A_05,localDate:date,startsAt:date+'T09:00:00+01:00',endsAt:date+'T11:00:00+01:00',durationMinutes:30,cap:4,reservedCount:0,breaks:[]};
 const query='SELECT count(*)::int AS n FROM shifts WHERE affiliation_id=$1 AND local_date=$2';
 const before=(await db.query(query,[shift.affiliationId,date])).rows[0].n;
 const denied=await post(path,shift,login.auth);
 const after=(await db.query(query,[shift.affiliationId,date])).rows[0].n;
 console.log('SEC-02 other doctor HTTP:',denied.status,'shift rows before/after:',before,after);
 assert.equal(denied.status,404);assert.equal(after,before);
 const own=await post(path,{...shift,affiliationId:D.affiliations.A_D1,roomId:D.rooms.A_04},login.auth);
 console.log('SEC-02 own doctor HTTP:',own.status);assert.equal(own.status,201);
 assert.equal((await db.query(query,[D.affiliations.A_D1,date])).rows[0].n,1);
});
test('SEC-03b: application authenticates with configured password and limited role',async()=>{
 const app=new pg.Client({connectionString:process.env.DATABASE_URL});
 await app.connect();
 try{
  const r=(await app.query('SELECT current_user AS role,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0];
  console.log('SEC-03b role:',r.role,'superuser:',r.rolsuper,'bypass RLS:',r.rolbypassrls);
  assert.equal(r.role,'cliniflow_app');assert.equal(r.rolsuper,false);assert.equal(r.rolbypassrls,false);
 }finally{await app.end()}
 const url=new URL(process.env.DATABASE_URL);url.password=randomUUID();
 const wrong=new pg.Client({connectionString:url.toString()});
 try{await assert.rejects(wrong.connect(),e=>e.code==='28P01')}finally{await wrong.end().catch(()=>{})}
 console.log('SEC-03b wrong DB password rejected');
});

test('SEC-01c: source budget limits password spraying and ignores spoofed forwarding headers',async()=>{
 await db.query("UPDATE login_throttle SET window_start=clock_timestamp()-interval '16 minutes' WHERE scope='source'");
 for(let i=0;i<120;i+=8){
  const attempts=await Promise.all(Array.from({length:8},(_,j)=>wrong(randomUUID()+'@example.test',{'X-Forwarded-For':'192.0.2.'+(i+j+1)})));
  attempts.forEach(r=>denied(r,401));
 }
 denied(await post('sessions',{identifier:'patientTwo',password:process.env.DEMO_USER_PASSWORD},{'X-Forwarded-For':'203.0.113.4'}),429);
 const rows=(await db.query("SELECT hits FROM login_throttle WHERE scope='source' AND window_start>clock_timestamp()-interval '15 minutes'")).rows;
 assert.deepEqual(rows,[{hits:120}]);
 await db.query("UPDATE login_throttle SET window_start=clock_timestamp()-interval '16 minutes' WHERE scope='source'");
 assert.equal((await post('sessions',{identifier:'patientTwo',password:process.env.DEMO_USER_PASSWORD})).status,201);
 console.log('SEC-01c 120 separate identifiers, 121st HTTP 429 despite spoofed forwarding header; expiry restores login');
});
test('SEC-01d: throttle rows hidden from non-auth application contexts',async()=>{
 const app=new pg.Client({connectionString:process.env.DATABASE_URL});await app.connect();
 try{
  await app.query('BEGIN');await app.query("SELECT set_config('app.role_context','patient',true)");
  assert.equal((await app.query('SELECT * FROM login_throttle')).rowCount,0);
  await assert.rejects(app.query("INSERT INTO login_throttle(bucket,scope,hits) VALUES($1,'account',1)",['0'.repeat(64)]),e=>e.code==='42501');
  await app.query('ROLLBACK');
 }finally{await app.end()}
 console.log('SEC-01d RLS denies access to counters outside auth context');
});
