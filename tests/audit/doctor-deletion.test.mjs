import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {DEMO_IDS as D} from '../../packages/db/dist/demo-ids.js';

test('DEL-01: authorized doctor account deletion, dependent records, revocation and safety guards',async()=>{
 const db=new pg.Client({connectionString:process.env.DATABASE_MIGRATION_URL});
 await db.connect();
 try{
 const base=process.env.AUDIT_API_URL??'http://127.0.0.1:4000/api/v1/';
 const A='clinics/'+D.clinics.A+'/',B='clinics/'+D.clinics.B+'/',pw=process.env.DEMO_USER_PASSWORD;
 const one=async(q,p=[])=>(await db.query(q,p)).rows[0];
 async function call(path,auth,body,expected=body?201:200,headers={}){
  const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...auth,...headers},body:body?JSON.stringify(body):undefined});
  const data=await r.json();
  assert.equal(r.status,expected,path+' HTTP status');
  return {data,auth:{cookie:r.headers.get('set-cookie')?.split(';')[0],'x-csrf-token':data.csrfToken}};
 }
 const login=async(identifier,password=pw)=>(await call('sessions',null,{identifier,password})).auth;
 const admin=await login('adminA'),other=await login('adminB'),desk=await login('receptionA'),patient=await login('patientOne');
 const doctor={name:'Synthetic Retirement Physician',email:randomUUID()+'@example.test',password:randomUUID(),locale:'fr',specialty:'pediatrics',fee:200000};
 const mid=(await call(A+'doctors/create',admin,doctor)).data.id;
 const doc=await login(doctor.email,doctor.password),doc2=await login(doctor.email,doctor.password);
 const {uid,pid,aid,sid,rid}=await one(`SELECT u.id uid,p.id pid,a.id aid,s.id sid,r.id rid
  FROM users u JOIN memberships m ON m.user_id=u.id JOIN practitioners p ON p.user_id=u.id
  JOIN affiliations a ON a.practitioner_id=p.id AND a.clinic_id=m.clinic_id
  JOIN services s ON s.affiliation_id=a.id JOIN resources r ON r.kind='practitioner' AND r.owner_ref=p.id
  WHERE m.id=$1`,[mid]);
 const count=async(table,column,value)=>(await one('SELECT count(*)::int n FROM '+table+' WHERE '+column+'=$1',[value])).n;
 const remove={id:mid,name:doctor.name,adminPassword:pw,permanent:true};
 const reject=async(auth=admin,payload=remove,status=409,path=A)=>call(path+'doctors/delete',auth,payload,status);
 await call(A+'care/profile',doc,{bio:'Synthetic bio',qualifications:'Synthetic qualification',photo:'data:image/jpeg;base64,/9j/'});
 assert.equal((await call('care/profile/'+aid,null)).data.photo,'data:image/jpeg;base64,/9j/');
 await reject(desk,remove,403);await reject(patient,remove,403);await reject(other,remove,409,B);
 await reject(admin,{...remove,adminPassword:randomUUID()},403);
 await reject(admin,{...remove,name:'Wrong name'},409);
 await reject({cookie:admin.cookie},remove,403);
 await reject(admin,{...remove,permanent:false},422);
 const shared=await one('SELECT display_name FROM users WHERE id=$1',[D.users.doctorD1]);
 await reject(admin,{...remove,id:D.memberships.doctorD1_A,name:shared.display_name});
 assert.equal(await count('memberships','user_id',D.users.doctorD1),2);
 assert.equal(await count('affiliations','practitioner_id',D.practitioners.D1),2);
 assert.equal(await count('users','id',uid),1);assert.equal(await count('credentials','user_id',uid),1);
 assert.equal(await count('sessions','user_id',uid),2);
 await call('sessions/current',doc);await call('sessions/current',doc2);
 console.log('DEL-01a role, other clinic, confirmation, password, CSRF and shared doctor protections: PASS');

 const later=new Date(Math.max(Date.now(),Date.parse(process.env.TEST_CLOCK_ISO))+10*86400000).toISOString().slice(0,10);
 const shift=(await call(A+'shifts',doc,{affiliationId:aid,roomId:D.rooms.A_05,localDate:later,startsAt:later+'T09:00:00+01:00',endsAt:later+'T10:00:00+01:00',durationMinutes:30,cap:2,reservedCount:0,breaks:[]})).data;
 await reject();
 const upcoming=(await call('me/bookings',patient,{slotId:shift.slotIds[0],serviceId:sid},201,{'Idempotency-Key':randomUUID()})).data.id;
 // Isolate the live-appointment guard even if a schedule was administratively closed.
 await db.query('UPDATE shifts SET closed=true WHERE id=$1',[shift.id]);
 await reject();
 await db.query('UPDATE shifts SET closed=false WHERE id=$1',[shift.id]);
 await call('me/bookings/'+upcoming+'/cancel',patient,{revision:1},200,{'Idempotency-Key':randomUUID()});
 await call(A+'shifts/close',doc,{id:shift.id});
 console.log('DEL-01b future schedule and nonterminal visit block deletion; canceled visit retained: PASS');

 // Synthetic historical completed visit; use the normal record, payment and surgery APIs.
 const pastShift=randomUUID(),pastSlot=randomUUID(),pastVisit=randomUUID();
 await db.query("INSERT INTO shifts(id,clinic_id,affiliation_id,room_id,local_date,starts_at,ends_at,duration_min,cap,closed) VALUES($1,$2,$3,$4,'2025-01-02','2025-01-02 09:00+01','2025-01-02 09:30+01',30,1,true)",[pastShift,D.clinics.A,aid,D.rooms.A_05]);
 await db.query("INSERT INTO slots(id,clinic_id,shift_id,starts_at,ends_at) VALUES($1,$2,$3,'2025-01-02 09:00+01','2025-01-02 09:30+01')",[pastSlot,D.clinics.A,pastShift]);
 await db.query("INSERT INTO appointments(id,clinic_id,patient_id,shift_id,slot_id,service_id,booked_by_user_id,starts_at,ends_at,status,fee_centimes_snapshot,ticket_number) VALUES($1,$2,$3,$4,$5,$6,$7,'2025-01-02 09:00+01','2025-01-02 09:30+01','completed',200000,'T-901')",[pastVisit,D.clinics.A,D.patients.A_patientOne,pastShift,pastSlot,sid,D.users.patientOne]);
 await call(A+'care/record',doc,{appointmentId:pastVisit,diagnosis:'Synthetic diagnosis',notes:'Private synthetic note',prescription:'Synthetic prescription',publish:false,version:0});
 await call(A+'care/record',doc,{appointmentId:pastVisit,diagnosis:'Synthetic diagnosis',notes:'Private synthetic note',prescription:'Synthetic prescription',publish:true,version:1});
 await call(A+'care/payment',desk,{appointmentId:pastVisit,method:'cash'});
 await call(A+'care/surgery',doc,{appointmentId:pastVisit,roomId:D.rooms.A_05,procedure:'Synthetic surgery',start:later+'T11:00:00+01:00',end:later+'T12:00:00+01:00'});
 const surgery=(await one('SELECT id FROM care_surgeries WHERE appointment_id=$1',[pastVisit])).id;
 await reject();
 await call(A+'care/surgery/cancel',doc,{id:surgery});
 console.log('DEL-01c outstanding surgery alone blocks deletion; cancellation releases it: PASS');

 await db.query("INSERT INTO auth_challenges(target,purpose,nonce,proof,expires_at,user_id) VALUES($1,'reset',$2,'synthetic-proof',now()+interval '10 minutes',$3)",[doctor.email,randomUUID(),uid]);
 await db.query("INSERT INTO request_keys(id,actor_user_id,route,idem_key,payload_digest,response_status,response_body) VALUES($1,$2,'audit-test',$3,'synthetic-digest',200,'{}')",[randomUUID(),uid,randomUUID()]);
 const removed=[['users','id',uid],['credentials','user_id',uid],['sessions','user_id',uid],['memberships','id',mid],['membership_roles','membership_id',mid],['care_profiles','practitioner_id',pid],['auth_challenges','user_id',uid],['request_keys','actor_user_id',uid]];
 for(const [table,col,id] of removed)assert(await count(table,col,id)>0,table+' precondition');
 const before=await one(`SELECT
 (SELECT to_jsonb(ap) FROM appointments ap WHERE id=$1) visit,
 (SELECT to_jsonb(ap) FROM appointments ap WHERE id=$2) canceled,
 (SELECT to_jsonb(cr) FROM care_records cr WHERE appointment_id=$1) chart,
 (SELECT to_jsonb(ci) FROM care_invoices ci WHERE appointment_id=$1) invoice,
 (SELECT to_jsonb(cs) FROM care_surgeries cs WHERE appointment_id=$1) surgery,
 (SELECT to_jsonb(p) FROM patients p WHERE id=$3) patient,
 (SELECT to_jsonb(pl) FROM patient_links pl WHERE id=$4) link`,[pastVisit,upcoming,D.patients.A_patientOne,D.patientLinks.A_patientOne]);
 const getHistory=async()=>{
  const visits=(await call('me/bookings',patient)).data.items;
  assert(visits.some(v=>v.id===pastVisit));assert(visits.some(v=>v.id===upcoming));
  const care=(await call('me/care',patient)).data;
  assert(care.records.some(v=>v.appointment_id===pastVisit));assert(care.invoices.some(v=>v.appointment_id===pastVisit));
  assert(!JSON.stringify(care).includes('Private synthetic note'));
 };
 await getHistory();
 const auditCount=await count('audit_events','actor_user_id',uid);
 assert(auditCount>0);
 assert((await call(A+'doctors/delete',admin,remove)).data.deleted);
 for(const [table,col,id] of removed)assert.equal(await count(table,col,id),0,table+' deleted');
 assert.equal(await count('audit_events','actor_user_id',uid),0);
 assert.equal(await count('audit_events','archived_actor_id',uid),auditCount);
 assert.equal((await one("SELECT count(*)::int n FROM audit_events WHERE actor_user_id=$1 AND object_id=$2 AND action='doctor.deleted'",[D.users.adminA,mid])).n,1);
 assert.deepEqual(await one('SELECT user_id,display_name FROM practitioners WHERE id=$1',[pid]),{user_id:null,display_name:doctor.name});
 assert.deepEqual(await one('SELECT published,duty FROM affiliations WHERE id=$1',[aid]),{published:false,duty:'off'});
 assert.equal((await one('SELECT published FROM services WHERE id=$1',[sid])).published,false);
 assert.equal((await one('SELECT active FROM resources WHERE id=$1',[rid])).active,false);
 assert.equal((await one('SELECT count(*)::int n FROM shifts WHERE affiliation_id=$1 AND NOT closed',[aid])).n,0);
 assert.equal((await one('SELECT count(*)::int n FROM slots WHERE shift_id IN (SELECT id FROM shifts WHERE affiliation_id=$1) AND NOT blocked',[aid])).n,0);
 const after=await one(`SELECT
 (SELECT to_jsonb(ap) FROM appointments ap WHERE id=$1) visit,
 (SELECT to_jsonb(ap) FROM appointments ap WHERE id=$2) canceled,
 (SELECT to_jsonb(cr) FROM care_records cr WHERE appointment_id=$1) chart,
 (SELECT to_jsonb(ci) FROM care_invoices ci WHERE appointment_id=$1) invoice,
 (SELECT to_jsonb(cs) FROM care_surgeries cs WHERE appointment_id=$1) surgery,
 (SELECT to_jsonb(p) FROM patients p WHERE id=$3) patient,
 (SELECT to_jsonb(pl) FROM patient_links pl WHERE id=$4) link`,[pastVisit,upcoming,D.patients.A_patientOne,D.patientLinks.A_patientOne]);
 assert.deepEqual(after,before,'retained historical data stays byte-for-byte identical');
 await getHistory();
 console.log('DEL-01d DB account, credentials, roles, profile/photo, sessions, OTP and request keys removed; patient and financial records unchanged: PASS');
 await call('sessions/current',doc,null,401);await call('sessions/current',doc2,null,401);
 await call(A+'care/doctor',doc,null,401);
 await call('sessions',null,{identifier:doctor.email,password:doctor.password},401);
 await call('care/profile/'+aid,null,null,404);
 await call('affiliations/'+aid+'/slots?date='+later,null,null,404);
 assert(!(await call(A+'operations',admin)).data.members.some(v=>v.id===mid));
 await reject();
 console.log('DEL-01e both sessions and old credentials rejected; public profile and appointment availability removed; repeated deletion rejected: PASS');
 }finally{await db.end()}
});
