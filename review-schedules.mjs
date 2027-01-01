import assert from 'node:assert/strict';
import {DEMO_IDS as D} from './packages/db/dist/demo-ids.js';
const base=(process.env.AUDIT_API_URL ?? 'http://127.0.0.1:4000/api/v1/'),a='clinics/'+D.clinics.A+'/',b='clinics/'+D.clinics.B+'/';
async function call(path,auth,body,status=body?201:200){const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...auth},body:body?JSON.stringify(body):undefined});const x=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(x));return {data:x,auth:{cookie:r.headers.get('set-cookie')?.split(';')[0],'x-csrf-token':x.csrfToken}}}
const login=async identifier=>(await call('sessions',undefined,{identifier,password:process.env.DEMO_USER_PASSWORD})).auth;
const doctor=await login('doctorD1'),desk=await login('receptionA'),admin=await login('adminA');
const x={affiliationId:D.affiliations.A_D1,roomId:D.rooms.A_04,localDate:'2027-01-10',startsAt:'2027-01-10T09:00:00+01:00',endsAt:'2027-01-10T12:00:00+01:00',durationMinutes:30,cap:5,reservedCount:1,breaks:[{startsAt:'2027-01-10T10:00:00+01:00',endsAt:'2027-01-10T10:30:00+01:00'}]};
await call(a+'shifts',desk,x,403);
await call(a+'shifts',doctor,{...x,affiliationId:D.affiliations.A_D2},404);
const shift=(await call(a+'shifts',doctor,x)).data;
assert.equal(shift.slotIds.length,5);
await call(b+'shifts',doctor,{...x,affiliationId:D.affiliations.B_D1,roomId:D.rooms.B_02},409);
const booked=(await call('affiliations/'+D.affiliations.A_D1+'/slots?date=2027-01-10',null)).data.slots;
assert.equal(booked.length,4);
const replacement=(await call(a+'shifts',doctor,{...x,replaceId:shift.id,cap:4})).data;
await call(a+'shifts/close',admin,{id:replacement.id});
const list=(await call(a+'operations',desk)).data.slots;assert(!list.some(s=>replacement.slotIds.includes(s.id)));
console.log('Schedule creation, reserved walk-ins, break, cross-clinic collision, replacement, closure PASS');
