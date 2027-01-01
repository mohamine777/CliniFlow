import pg from 'pg';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {DbService} from './apps/api/dist/db/db.service.js';import {ReminderService} from './apps/api/dist/clinics/reminder.service.js';import {DEMO_IDS as D} from './packages/db/dist/demo-ids.js';
const conn=new pg.Client({connectionString:process.env.DATABASE_MIGRATION_URL});await conn.connect();
const uid=D.users.patientOne;
// Test fixture only: opt-in and synthetic mail. Select a confirmed owned booking from the preceding API test.
await conn.query("UPDATE users SET verified_identifier='synthetic-reminder@example.test',contact_verified_at=now(),verification_channel='live' WHERE id=$1",[uid]);
await conn.query('INSERT INTO care_reminder_preferences(user_id,enabled) VALUES($1,true) ON CONFLICT(user_id) DO UPDATE SET enabled=true',[uid]);
const ap=(await conn.query("SELECT a.id,a.revision,a.starts_at,a.ends_at FROM appointments a JOIN patient_links l ON l.clinic_id=a.clinic_id AND l.patient_id=a.patient_id WHERE l.user_id=$1 AND a.status='confirmed' LIMIT 1",[uid])).rows[0];
await conn.query("UPDATE appointments SET starts_at=now()+interval '2 hour',ends_at=now()+interval '3 hour',revision=revision+1 WHERE id=$1",[ap.id]);
const db=new DbService(),worker=new ReminderService(db);
try{
 await worker.tick();
 await worker.tick();
 const msgs=readFileSync(process.env.AUDIT_MAIL_FILE,'utf8').trim().split('\n').map(s=>JSON.parse(s)).filter(m=>m.to==='synthetic-reminder@example.test');
 assert.equal(msgs.length,1);assert(!msgs[0].text.includes('Review dependent'));
 const claimed=(await conn.query('SELECT sent_at FROM care_reminder_log WHERE appointment_id=$1 AND revision=$2 AND user_id=$3',[ap.id,ap.revision+1,uid])).rows[0];assert(claimed.sent_at);
 console.log('GMAIL reminder worker (mock): single delivery, no medical data, duplicate suppressed PASS');
}finally{
 await conn.query('UPDATE appointments SET starts_at=$2,ends_at=$3,revision=$4 WHERE id=$1',[ap.id,ap.starts_at,ap.ends_at,ap.revision]);
 await conn.query("UPDATE users SET verified_identifier='patientOne',contact_verified_at=NULL,verification_channel=NULL WHERE id=$1",[uid]);
 await conn.query('DELETE FROM care_reminder_preferences WHERE user_id=$1',[uid]);
 await db.onModuleDestroy();await conn.end();
}
