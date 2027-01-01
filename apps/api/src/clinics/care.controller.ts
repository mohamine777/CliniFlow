import { Body, Controller, Get, Header, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import type pg from 'pg';
import { hashPassword } from '@cliniflow/db';
import { DbService } from '../db/db.service.js';
import { SessionGuard, type AuthedRequest } from '../auth/auth.service.js';
import { parseOrThrow } from '../common/validate.js';
import { ApiException,isPgError } from '../common/api-error.js';

const id=z.string().uuid();
const txt=(max:number)=>z.string().trim().max(max);
const conflict=()=>new ApiException(409,'REVISION_CONFLICT');
const missing=()=>new ApiException(404,'NOT_FOUND');
const denied=()=>new ApiException(403,'FORBIDDEN');
const dateSchema=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(v+'T00:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===v;});
const desk=['secretary','clinic_admin'];
const doctor=['doctor'];
const baseVisit=`SELECT a.id,a.clinic_id,a.patient_id,a.status,a.starts_at,a.revision,a.fee_centimes_snapshot,a.ticket_number,
 p.full_name AS patient_name,d.display_name AS doctor_name,c.name AS clinic_name,sh.affiliation_id,a.service_id
 FROM appointments a JOIN patients p ON p.id=a.patient_id JOIN shifts sh ON sh.id=a.shift_id
 JOIN affiliations f ON f.id=sh.affiliation_id JOIN practitioners d ON d.id=f.practitioner_id JOIN clinics c ON c.id=a.clinic_id`;
async function audit(c:pg.PoolClient,uid:string,clinic:string,object:string,action:string){
 await c.query("INSERT INTO audit_events(id,actor_user_id,clinic_id,object_type,object_id,action,metadata) VALUES(gen_random_uuid(),$1,$2,'care',$3,$4,'{}')",[uid,clinic,object,action]);
}
async function safe<T>(callback:()=>Promise<T>){
 try{return await callback()}catch(e){if(['23505','23514','23P01','40001','40P01'].some(code=>isPgError(e,code)))throw conflict();throw e}
}
@Controller('api/v1/clinics/:clinicId/care')
@UseGuards(SessionGuard)
export class CareStaffController{
 constructor(private readonly db:DbService){}
 private tx<T>(r:AuthedRequest,clinic:string,roles:string[],fn:(c:pg.PoolClient,uid:string)=>Promise<T>){
  parseOrThrow(id,clinic);
  if(!r.auth!.memberships.some(m=>m.clinicId===clinic&&m.roles.some(v=>roles.includes(v))))throw denied();
  const uid=r.auth!.userId;
  return safe(()=>this.db.withTx({roleContext:'staff',clinicId:clinic,userId:uid},c=>fn(c,uid)));
 }
 @Get('doctor')
 @Header('Cache-Control','private, no-store')
 doctorPage(@Req()r:AuthedRequest,@Param('clinicId')clinic:string){
  return this.tx(r,clinic,doctor,async(c,uid)=>{
   const visits=(await c.query(baseVisit+" WHERE a.clinic_id=$1 AND d.user_id=$2 AND a.status IN ('consulting','completed') ORDER BY a.starts_at DESC LIMIT 100",[clinic,uid])).rows;
   const records=(await c.query('SELECT * FROM care_records WHERE care_doctor(appointment_id)')).rows;
   const surgeries=(await c.query('SELECT s.*,r.label AS room FROM care_surgeries s JOIN rooms r ON r.id=s.room_id WHERE care_doctor(s.appointment_id) ORDER BY s.starts_at DESC LIMIT 100')).rows;
   const rooms=(await c.query('SELECT id,label FROM rooms WHERE clinic_id=$1 AND active ORDER BY label',[clinic])).rows;
   const profile=(await c.query('SELECT p.id,bio,qualifications,photo FROM practitioners p LEFT JOIN care_profiles cp ON cp.practitioner_id=p.id WHERE p.user_id=$1',[uid])).rows[0];
   return {visits,records,surgeries,rooms,profile};
  })
 }
 @Post('record')
 record(@Req()r:AuthedRequest,@Param('clinicId')clinic:string,@Body()raw:unknown){
  const x=parseOrThrow(z.object({appointmentId:id,diagnosis:txt(4000).min(1),notes:txt(8000),prescription:txt(8000),publish:z.boolean(),version:z.number().int().nonnegative()}).strict(),raw);
  return this.tx(r,clinic,doctor,async(c,uid)=>{
   const a=(await c.query("SELECT id FROM appointments WHERE id=$1 AND clinic_id=$2 AND care_doctor(id) AND status IN ('consulting','completed') FOR UPDATE",[x.appointmentId,clinic])).rows[0];if(!a)throw missing();
   const existing=(await c.query('SELECT version,published_at FROM care_records WHERE appointment_id=$1',[x.appointmentId])).rows[0];
   if(existing?.published_at||(existing?.version??0)!==x.version)throw conflict();
   const saved=existing
     ? await c.query('UPDATE care_records SET diagnosis=$2,notes=$3,prescription=$4,published_at=CASE WHEN $5 THEN now() END,updated_at=now(),version=version+1 WHERE appointment_id=$1 AND version=$6 AND published_at IS NULL RETURNING appointment_id',[x.appointmentId,x.diagnosis,x.notes,x.prescription,x.publish,x.version])
     : await c.query('INSERT INTO care_records(appointment_id,diagnosis,notes,prescription,published_at) VALUES($1,$2,$3,$4,CASE WHEN $5 THEN now() END) RETURNING appointment_id',[x.appointmentId,x.diagnosis,x.notes,x.prescription,x.publish]);
   if(!saved.rowCount)throw conflict();
   await audit(c,uid,clinic,x.appointmentId,x.publish?'record.published':'record.saved');return {ok:true};
  })
 }
 @Post('profile')
 profile(@Req()r:AuthedRequest,@Param('clinicId')clinic:string,@Body()raw:unknown){
  const x=parseOrThrow(z.object({bio:txt(2000),qualifications:txt(1500),photo:z.string().max(85000).refine(v=>!v||/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v)&&Buffer.from(v.split(',')[1]??'','base64').subarray(0,3).equals(Buffer.from([255,216,255])))}).strict(),raw);
  return this.tx(r,clinic,doctor,async(c,uid)=>{
   const res=await c.query('INSERT INTO care_profiles(practitioner_id,bio,qualifications,photo) SELECT id,$2,$3,$4 FROM practitioners WHERE user_id=$1 ON CONFLICT(practitioner_id) DO UPDATE SET bio=excluded.bio,qualifications=excluded.qualifications,photo=excluded.photo RETURNING practitioner_id',[uid,x.bio,x.qualifications,x.photo]);
   if(!res.rowCount)throw missing();await audit(c,uid,clinic,res.rows[0].practitioner_id,'profile.updated');return {ok:true};
  })
 }
 @Post('surgery')
 surgery(@Req()r:AuthedRequest,@Param('clinicId')clinic:string,@Body()raw:unknown){
  const x=parseOrThrow(z.object({appointmentId:id,roomId:id,procedure:txt(2000).min(1),start:z.string().datetime({offset:true}),end:z.string().datetime({offset:true})}).strict(),raw);
  return this.tx(r,clinic,doctor,async(c,uid)=>{
   if(Date.parse(x.start)<=this.db.clock.now().getTime()||Date.parse(x.end)<=Date.parse(x.start)||Date.parse(x.end)-Date.parse(x.start)>24*3600000)throw conflict();
   const a=(await c.query(`SELECT f.practitioner_id FROM appointments a JOIN shifts sh ON sh.id=a.shift_id JOIN affiliations f ON f.id=sh.affiliation_id WHERE a.id=$1 AND a.clinic_id=$2 AND care_doctor(a.id) AND a.status IN ('consulting','completed') FOR UPDATE OF a`,[x.appointmentId,clinic])).rows[0];
   if(!a)throw missing();
   if(!(await c.query('SELECT id FROM rooms WHERE clinic_id=$1 AND id=$2 AND active',[clinic,x.roomId])).rowCount)throw missing();
   const resources=(await c.query("SELECT id,kind FROM resources WHERE active AND ((kind='practitioner' AND owner_ref=$1) OR (kind='room' AND owner_ref=$2)) ORDER BY id FOR UPDATE",[a.practitioner_id,x.roomId])).rows;
   if(resources.length!==2)throw conflict();
   if((await c.query('SELECT fn_busy_shift($1,$2,$3,$4) AS busy',[a.practitioner_id,x.roomId,x.start,x.end])).rows[0].busy)throw conflict();
   const ids:Record<string,string>={};
   for(const resource of resources){
    const res=await c.query("INSERT INTO reservations(id,resource_id,clinic_id,start_at,end_at,kind) VALUES(gen_random_uuid(),$1,$2,$3,$4,'surgery_block') RETURNING id",[resource.id,clinic,x.start,x.end]);ids[resource.kind]=res.rows[0].id;
   }
   const res=await c.query('INSERT INTO care_surgeries(appointment_id,room_id,procedure_name,starts_at,ends_at,doctor_reservation,room_reservation) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[x.appointmentId,x.roomId,x.procedure,x.start,x.end,ids.practitioner,ids.room]);
   await audit(c,uid,clinic,res.rows[0].id,'surgery.scheduled');return {ok:true};
  })
 }
 @Post('surgery/cancel')
 cancelSurgery(@Req()r:AuthedRequest,@Param('clinicId')clinic:string,@Body()raw:unknown){
  const x=parseOrThrow(z.object({id}).strict(),raw);
  return this.tx(r,clinic,doctor,async(c,uid)=>{
   const s=(await c.query('UPDATE care_surgeries SET canceled_at=now() WHERE id=$1 AND canceled_at IS NULL AND starts_at>$2 RETURNING doctor_reservation,room_reservation',[x.id,this.db.clock.now()])).rows[0];if(!s)throw conflict();
   await c.query('UPDATE reservations SET active=false WHERE clinic_id=$1 AND id=ANY($2::uuid[])',[clinic,[s.doctor_reservation,s.room_reservation]]);
   await audit(c,uid,clinic,x.id,'surgery.canceled');return {ok:true};
  })
 }
 @Get('desk')
 @Header('Cache-Control','private, no-store')
 deskPage(@Req()r:AuthedRequest,@Param('clinicId')clinic:string){
  return this.tx(r,clinic,desk,async(c)=>{
   return {visits:(await c.query(baseVisit+" WHERE a.clinic_id=$1 ORDER BY a.starts_at DESC LIMIT 150",[clinic])).rows,
    invoices:(await c.query('SELECT * FROM care_invoices WHERE clinic_id=$1',[clinic])).rows,
    patients:(await c.query("SELECT p.id,p.full_name FROM patients p WHERE p.clinic_id=$1 AND NOT EXISTS(SELECT FROM patient_links l WHERE l.clinic_id=p.clinic_id AND l.patient_id=p.id AND l.scope='self' AND l.revoked_at IS NULL) ORDER BY p.full_name LIMIT 200",[clinic])).rows};
  })
 }
 @Post('payment')
 payment(@Req()r:AuthedRequest,@Param('clinicId')clinic:string,@Body()raw:unknown){
  const x=parseOrThrow(z.object({appointmentId:id,method:z.enum(['cash','card'])}).strict(),raw);
  return this.tx(r,clinic,desk,async(c,uid)=>{
   const a=(await c.query("SELECT fee_centimes_snapshot FROM appointments WHERE clinic_id=$1 AND id=$2 AND status IN ('confirmed','waiting','called','consulting','completed') FOR UPDATE",[clinic,x.appointmentId])).rows[0];if(!a)throw missing();
   const res=await c.query('INSERT INTO care_invoices(appointment_id,clinic_id,amount,method,received_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT(appointment_id) DO NOTHING RETURNING invoice_no',[x.appointmentId,clinic,a.fee_centimes_snapshot,x.method,uid]);if(!res.rowCount)throw conflict();
   await audit(c,uid,clinic,x.appointmentId,'payment.recorded');return {ok:true};
  })
 }
 @Post('account')
 account(@Req()r:AuthedRequest,@Param('clinicId')clinic:string,@Body()raw:unknown){
  const x=parseOrThrow(z.object({patientId:id,email:z.string().trim().email().max(160).transform(v=>v.toLowerCase()),password:z.string().min(12).max(128),confirmed:z.literal(true)}).strict(),raw);
  return this.tx(r,clinic,desk,async(c,uid)=>{
   const p=(await c.query('SELECT full_name FROM patients WHERE id=$1 AND clinic_id=$2 FOR UPDATE',[x.patientId,clinic])).rows[0];if(!p)throw missing();
   if((await c.query("SELECT FROM patient_links WHERE patient_id=$1 AND clinic_id=$2 AND scope='self' AND revoked_at IS NULL",[x.patientId,clinic])).rowCount)throw conflict();
   const user=crypto.randomUUID();
   await c.query('INSERT INTO users(id,verified_identifier,display_name) VALUES($1,$2,$3)',[user,x.email,p.full_name]);
   await c.query('INSERT INTO credentials(user_id,password_hash) VALUES($1,$2)',[user,hashPassword(x.password)]);
   await c.query("INSERT INTO patient_links(id,clinic_id,patient_id,user_id,scope,verified_by) VALUES(gen_random_uuid(),$1,$2,$3,'self',$4)",[clinic,x.patientId,user,uid]);
   await audit(c,uid,clinic,x.patientId,'patient.account_created');return {ok:true};
  })
 }
 @Get('move-slots/:appointmentId')
 @Header('Cache-Control','private, no-store')
 moveSlots(@Req()r:AuthedRequest,@Param('clinicId')clinic:string,@Param('appointmentId')aid:string,@Query('date')date:string){
  return this.tx(r,clinic,desk,async(c)=>(await c.query('SELECT * FROM care_move_slots($1,$2,$3)',[parseOrThrow(id,aid),parseOrThrow(dateSchema,date),this.db.clock.now()])).rows);
 }
 @Post('move')
 move(@Req()r:AuthedRequest,@Param('clinicId')clinic:string,@Body()raw:unknown){
  const x=parseOrThrow(z.object({appointmentId:id,revision:z.number().int().positive(),slotId:id.nullable()}).strict(),raw);
  return this.tx(r,clinic,desk,async(c)=>{
   if(!(await c.query('SELECT care_move($1,$2,$3,$4) AS ok',[x.appointmentId,x.revision,x.slotId,this.db.clock.now()])).rows[0].ok)throw conflict();return {ok:true};
  })
 }
}
@Controller('api/v1/me/care')
@UseGuards(SessionGuard)
export class CarePatientController{
 constructor(private readonly db:DbService){}
 private tx<T>(r:AuthedRequest,fn:(c:pg.PoolClient,uid:string)=>Promise<T>){
  const uid=r.auth!.userId;return safe(()=>this.db.withTx({roleContext:'patient',userId:uid},c=>fn(c,uid)));
 }
 @Get()
 @Header('Cache-Control','private, no-store')
 overview(@Req()r:AuthedRequest){
  return this.tx(r,async(c,uid)=>({
   visits:(await c.query(baseVisit.replace('SELECT a.id,','SELECT care_self(a.id) AS self, care_paid(a.id) AS paid,a.id,')+' ORDER BY a.starts_at DESC LIMIT 150')).rows,
   records:(await c.query('SELECT * FROM care_my_records()')).rows,
   ratings:(await c.query('SELECT appointment_id,doctor_score,clinic_score FROM care_ratings')).rows,
   invoices:(await c.query('SELECT * FROM care_invoices')).rows,
   family:(await c.query('SELECT id,name,relationship FROM care_family ORDER BY name')).rows,
   reminderServiceActive:process.env.REMINDERS_ENABLED==='true'&&process.env.OTP_MODE==='live'&&!!process.env.GMAIL_USER&&!!process.env.GMAIL_APP_PASSWORD,
   reminder:(await c.query('SELECT COALESCE(p.enabled,false) AS enabled,(u.contact_verified_at IS NOT NULL AND u.verification_channel IS NOT DISTINCT FROM \'live\' AND u.verified_identifier LIKE \'%@%\') AS eligible FROM users u LEFT JOIN care_reminder_preferences p ON p.user_id=u.id WHERE u.id=$1',[uid])).rows[0],
  }))
 }
 @Get('family')
 @Header('Cache-Control','private, no-store')
 family(@Req()r:AuthedRequest){return this.tx(r,async(c)=>(await c.query('SELECT id,name,relationship FROM care_family ORDER BY name')).rows)}
 @Post('family')
 addFamily(@Req()r:AuthedRequest,@Body()raw:unknown){
  const x=parseOrThrow(z.object({name:txt(100).min(2),relationship:z.enum(['child','parent','spouse','other']),confirmed:z.literal(true)}).strict(),raw);
  return this.tx(r,async(c,uid)=>{
   await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[uid]);
   if(Number((await c.query('SELECT count(*) FROM care_family')).rows[0].count)>=12)throw conflict();
   await c.query('INSERT INTO care_family(owner_id,name,relationship) VALUES($1,$2,$3)',[uid,x.name,x.relationship]);return {ok:true};
  })
 }
 @Get('move-slots/:appointmentId')
 @Header('Cache-Control','private, no-store')
 moveSlots(@Req()r:AuthedRequest,@Param('appointmentId')aid:string,@Query('date')date:string){
  return this.tx(r,async(c)=>(await c.query('SELECT * FROM care_move_slots($1,$2,$3)',[parseOrThrow(id,aid),parseOrThrow(dateSchema,date),this.db.clock.now()])).rows);
 }
 @Post('move')
 move(@Req()r:AuthedRequest,@Body()raw:unknown){
  const x=parseOrThrow(z.object({appointmentId:id,revision:z.number().int().positive(),slotId:id}).strict(),raw);
  return this.tx(r,async(c)=>{if(!(await c.query('SELECT care_move($1,$2,$3,$4) AS ok',[x.appointmentId,x.revision,x.slotId,this.db.clock.now()])).rows[0].ok)throw conflict();return {ok:true}});
 }
 @Post('rating')
 rate(@Req()r:AuthedRequest,@Body()raw:unknown){
  const x=parseOrThrow(z.object({appointmentId:id,doctorScore:z.number().int().min(1).max(5),clinicScore:z.number().int().min(1).max(5)}).strict(),raw);
  return this.tx(r,async(c)=>{
   const res=await c.query("INSERT INTO care_ratings(appointment_id,affiliation_id,clinic_id,doctor_score,clinic_score) SELECT a.id,s.affiliation_id,a.clinic_id,$2,$3 FROM appointments a JOIN shifts s ON s.id=a.shift_id WHERE a.id=$1 AND a.status='completed' AND care_self(a.id) ON CONFLICT(appointment_id) DO NOTHING RETURNING appointment_id",[x.appointmentId,x.doctorScore,x.clinicScore]);if(!res.rowCount)throw conflict();return {ok:true};
  })
 }
 @Post('reminder')
 reminder(@Req()r:AuthedRequest,@Body()raw:unknown){
  const x=parseOrThrow(z.object({enabled:z.boolean()}).strict(),raw);
  return this.tx(r,async(c,uid)=>{
   const res=await c.query("INSERT INTO care_reminder_preferences(user_id,enabled) SELECT id,$2 FROM users WHERE id=$1 AND (NOT $2 OR (contact_verified_at IS NOT NULL AND verification_channel='live' AND verified_identifier LIKE '%@%')) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled RETURNING user_id",[uid,x.enabled]);if(!res.rowCount)throw conflict();return {ok:true};
  })
 }
}
@Controller('api/v1/care')
export class CarePublicController{
 constructor(private readonly db:DbService){}
 @Get('profile/:affiliationId')
 profile(@Param('affiliationId')aid:string){
  parseOrThrow(id,aid);
  return this.db.withTx({roleContext:'public'},async(c)=>{
   const p=(await c.query("SELECT cp.bio,cp.qualifications,cp.photo,care_rating_summary(f.id) AS ratings FROM affiliations f JOIN clinics cl ON cl.id=f.clinic_id LEFT JOIN care_profiles cp ON cp.practitioner_id=f.practitioner_id WHERE f.id=$1 AND f.published AND cl.publication_status='published'",[aid])).rows[0];if(!p)throw missing();return p;
  })
 }
}
