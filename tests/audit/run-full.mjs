// Run exclusively on a disposable local *_test database. Tests reset its public schema.
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
const owner=process.env.TEST_DATABASE_MIGRATION_URL,app=process.env.TEST_DATABASE_URL;
if (!owner||!app) throw Error('Set TEST_DATABASE_MIGRATION_URL and TEST_DATABASE_URL explicitly');
const o=new URL(owner),a=new URL(app);
if(!['127.0.0.1','localhost','[::1]'].includes(o.hostname)||a.hostname!==o.hostname||a.port!==o.port||a.pathname!==o.pathname||!o.pathname.endsWith('_test')||a.username!=='cliniflow_app'||!a.password)throw Error('Refusing to run on anything other than a matching isolated localhost *_test database');
const temp=mkdtempSync(path.join(tmpdir(),'cliniflow-audit-'));
const mail=path.join(temp,'mail.jsonl');
const env={...process.env,DATABASE_MIGRATION_URL:owner,DATABASE_URL:app,API_PORT:'4000',AUDIT_API_URL:'http://127.0.0.1:4000/api/v1/',AUDIT_WEB_URL:'http://127.0.0.1:3018',API_INTERNAL_URL:'http://127.0.0.1:4000',DEMO_USER_PASSWORD:randomBytes(24).toString('hex'),CSRF_SECRET:randomBytes(32).toString('hex'),TEST_CLOCK_ISO:'2027-01-05T09:05:00+01:00',SEED_MODE:'fixture',OTP_MODE:'live',OTP_SECRET:randomBytes(32).toString('hex'),GMAIL_USER:'synthetic@example.test',GMAIL_APP_PASSWORD:randomBytes(8).toString('hex'),REMINDERS_ENABLED:'false',AUDIT_MAIL_FILE:mail};
const results=[];
const npm=process.env.npm_execpath;
const python=process.env.PYTHON_EXECUTABLE??(process.platform==='win32'?'python':'python3');
const hook=path.resolve('tests/audit/mock-mail.mjs');
const node=process.execPath;
function run(name,command,args,opts={}){
 console.log('\n===== '+name+' =====');
 const x=spawnSync(command,args,{env:{...env,...opts},stdio:'inherit',shell:false});
 if(x.error)console.error(name,x.error.message);
 const status=x.status??1;results.push([name,status]);console.log('===== '+name+' EXIT '+status+' =====');return status===0;
}
function npmRun(name,args){return npm?run(name,node,[npm,...args]):run(name,process.platform==='win32'?'npm.cmd':'npm',args)}
function skip(name,reason){results.push([name,'SKIPPED']);console.log('===== '+name+' SKIPPED: '+reason+' =====')}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let api,web;
async function ready(url){
 for(let i=0;i<70;i++){try{const r=await fetch(url);if(r.ok)return true}catch{/* Retry while the local service starts. */}await sleep(250)}
 return false;
}
async function stop(p){if(!p)return;p.kill();for(let i=0;i<20&&p.exitCode===null;i++)await sleep(100)}
function reset(name){writeFileSync(mail,'',{mode:0o600});return run(name,node,['packages/db/dist/reset-test-db.js'],{NODE_ENV:'test'})}
async function server(){
 api=spawn(node,['--import',hook,'apps/api/dist/main.js'],{env:{...env,NODE_ENV:'test'},stdio:'ignore'});
 return ready('http://127.0.0.1:4000/api/v1/health');
}
try{
 const built=npmRun('production build',['run','build']);
 npmRun('lint',['run','lint']);
 npmRun('typecheck',['run','typecheck']);
 run('PROD-11 to PROD-13 deployment configuration static checks',python,['tests/audit/production-config.py']);
 if(!built){skip('all runtime tests','build failed')}else{
  npmRun('unit tests',['run','test']);
  run('SEC-03 static migration password check',node,['--test','tests/audit/static-password.test.mjs']);
  // Existing project test workspace: its own hooks reset/seed the database.
  npmRun('original acceptance suite T01-T06',['run','test:e2e']);
  if(reset('clean DB for review integration and browser')&&await server()){
   const review=run('dashboard integration review',node,['review-test.mjs']);
   if(review)run('reminder worker (mock mail)',node,['--import',hook,'review-reminder.mjs']);
   else skip('reminder worker','requires integration test fixtures');
   run('schedule review',node,['review-schedules.mjs']);
   web=spawn(node,['node_modules/next/dist/bin/next','start','apps/web','-p','3018','-H','127.0.0.1'],{env:{...env,NODE_ENV:'production'},stdio:'ignore'});
   if(await ready('http://127.0.0.1:3018/fr')){
    if(review)run('12 role-language browser review',python,['tests/audit/review-ui.py']);
    else skip('12 role-language browser review','requires integration test fixtures');
    if(review)run('Emerald UI and public doctor photo',python,['tests/audit/emerald-ui.py']);
    else skip('Emerald UI and public doctor photo','requires integration test fixtures');
    run('Emerald email OTP signup and recovery in 3 languages',python,['tests/audit/emerald-auth-flow.py']);
    run('SEC-04 browser login next redirects',python,['tests/audit/redirect_test.py']);
   }else{skip('browser tests','web server did not start')}
   await stop(web);web=undefined;await stop(api);api=undefined;
  }else{skip('dashboard integration, reminder, schedules, browser review, redirects','clean DB reset or API startup failed');await stop(api);api=undefined}
  if(reset('clean DB for targeted audit and security')&&await server()){
   run('AUD-01 to AUD-04 targeted audit',node,['audit-targeted.mjs']);
   run('DEL-01 doctor account deletion and historical preservation',node,['--test','tests/audit/doctor-deletion.test.mjs']);
   run('SEC-01 SEC-02 SEC-03b',node,['--test','--test-concurrency=1','tests/audit/security.test.mjs']);
   await stop(api);api=undefined;
   run('PROD-01 to PROD-10 production-mode rehearsal',node,['--test','--test-concurrency=1','tests/audit/production.test.mjs']);
  }else skip('targeted audit and security tests','clean DB reset or API startup failed');
 }
}finally{
 await stop(web);await stop(api);rmSync(temp,{recursive:true,force:true});
 console.log('\n===== SUITE COMMAND SUMMARY =====');
 for(const [name,status] of results)console.log(name+': '+(status===0?'PASS':status==='SKIPPED'?'SKIPPED':'FAIL (exit '+status+')'));
 console.log('Commands:',results.length,'passed:',results.filter(r=>r[1]===0).length,'failed:',results.filter(r=>typeof r[1]==='number'&&r[1]!==0).length,'skipped:',results.filter(r=>r[1]==='SKIPPED').length);
 if(results.some(r=>r[1]!==0))process.exitCode=1;
}
