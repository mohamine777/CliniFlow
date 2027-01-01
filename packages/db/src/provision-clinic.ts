import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { normalizeContact, normalizeWilaya } from '@cliniflow/contracts';

type ClinicInput = {
  slug: string; name: string; wilaya: string; commune: string; address: string;
  adminEmail: string; roomCode: string; roomLabel: string; publish: boolean;
};

export function parseClinicInput(raw: unknown): ClinicInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Expected clinic provisioning object');
  const input=raw as Record<string,unknown>;
  const fields=['slug','name','wilaya','commune','address','adminEmail','roomCode','roomLabel','publish','confirm'];
  if (Object.keys(input).some(k=>!fields.includes(k)) || input.confirm!=='APPROVE_NEW_CLINIC' || typeof input.publish!=='boolean') throw new Error('Explicit clinic approval required');
  const str=(key:string,max:number):string=>{
    const val=input[key];if(typeof val!=='string'||!val.trim()||val.trim().length>max)throw new Error('Invalid provisioning field: '+key);return val.trim();
  };
  const slug=str('slug',64),email=normalizeContact(str('adminEmail',254)),wilaya=normalizeWilaya(str('wilaya',100)),roomCode=str('roomCode',24);
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||!email?.includes('@')||!wilaya||!/^[A-Za-z0-9_-]+$/.test(roomCode)) throw new Error('Invalid slug, verified email, wilaya or room code');
  return {slug,name:str('name',120),wilaya,commune:str('commune',100),address:str('address',250),adminEmail:email,roomCode,roomLabel:str('roomLabel',100),publish:input.publish};
}

// Offline operator-only provisioning. It accepts a previously OTP-verified new account;
// it never creates a password, bypasses OTP, publishes a real clinic automatically or opens an API.
export async function provisionClinic(connectionString:string,input:ClinicInput):Promise<{clinicId:string;membershipId:string}>{
 const c=new pg.Client({connectionString});await c.connect();
 try{
  await c.query('BEGIN');
  await c.query('SET LOCAL row_security=off');
  const privileged=(await c.query(`SELECT current_user='cliniflow_owner' AND pg_has_role(current_user,(SELECT relowner FROM pg_class WHERE oid='public.clinics'::regclass),'MEMBER') AS ok`)).rows[0]?.ok;
  if(!privileged)throw new Error('Owner-only provisioning');
  // A new verified user must not already represent a clinic, operator or linked patient.
  const account=(await c.query<{id:string}>(`SELECT u.id FROM users u JOIN credentials cr ON cr.user_id=u.id
    WHERE u.verified_identifier=$1 AND u.status='active' AND u.contact_verified_at IS NOT NULL AND u.verification_channel='live'
    FOR UPDATE OF cr,u`,[input.adminEmail])).rows[0];
  if(!account)throw new Error('Verified administrator account required');
  const conflicts=(await c.query(`SELECT EXISTS(SELECT FROM memberships WHERE user_id=$1)
   OR EXISTS(SELECT FROM platform_operators WHERE user_id=$1)
   OR EXISTS(SELECT FROM practitioners WHERE user_id=$1)
   OR EXISTS(SELECT FROM patient_links WHERE user_id=$1 OR verified_by=$1)
   OR EXISTS(SELECT FROM care_family WHERE owner_id=$1) AS conflict`,[account.id])).rows[0]?.conflict;
  if(conflicts)throw new Error('Administrator account must be new and unassigned');
  const clinicId=randomUUID(),membershipId=randomUUID(),roomId=randomUUID();
  await c.query('INSERT INTO clinics(id,slug,name,publication_status,wilaya,commune,address) VALUES($1,$2,$3,$4,$5,$6,$7)',[clinicId,input.slug,input.name,input.publish?'published':'draft',input.wilaya,input.commune,input.address]);
  await c.query('INSERT INTO rooms(id,clinic_id,code,label) VALUES($1,$2,$3,$4)',[roomId,clinicId,input.roomCode,input.roomLabel]);
  await c.query("INSERT INTO resources(id,kind,owner_ref) VALUES($1,'room',$2)",[randomUUID(),roomId]);
  await c.query('INSERT INTO memberships(id,clinic_id,user_id) VALUES($1,$2,$3)',[membershipId,clinicId,account.id]);
  await c.query("INSERT INTO membership_roles(clinic_id,membership_id,role) VALUES($1,$2,'clinic_admin')",[clinicId,membershipId]);
  await c.query('UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',[account.id]);
  await c.query("INSERT INTO audit_events(id,clinic_id,object_type,object_id,action,metadata) VALUES($1,$2,'clinic',$2::uuid::text,'clinic.provisioned',jsonb_build_object('source','offline-operator'))",[randomUUID(),clinicId]);
  await c.query('COMMIT');
  return {clinicId,membershipId};
 }catch(err){await c.query('ROLLBACK').catch(()=>undefined);throw err}finally{await c.end()}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const main=async()=>{
  const file=process.env.CLINIFLOW_PROVISION_FILE,url=process.env.DATABASE_MIGRATION_URL;
  if(!file||!url)throw new Error('Explicit provisioning file and owner URL required');
  const raw=await readFile(file,'utf8');
  if(raw.length>8192)throw new Error('Provisioning document exceeds limit');
  await provisionClinic(url,parseClinicInput(JSON.parse(raw)));
  console.log('Clinic provisioned. Administrator must sign in again.');
 };
 main().catch(()=>{console.error('Clinic provisioning refused. Confirm clinic approval, owner configuration, verified new administrator and unique slug.');process.exitCode=1});
}
