import { Injectable,OnModuleInit,OnModuleDestroy } from '@nestjs/common';
import nodemailer from 'nodemailer';
import { DbService } from '../db/db.service.js';
@Injectable()
export class ReminderService implements OnModuleInit,OnModuleDestroy{
 private timer?:ReturnType<typeof setInterval>;
 private running=false;
 constructor(private readonly db:DbService){}
 onModuleInit(){
  if(process.env.REMINDERS_ENABLED==='true'&&process.env.OTP_MODE==='live'&&process.env.GMAIL_USER&&process.env.GMAIL_APP_PASSWORD){
   this.timer=setInterval(()=>void this.tick(),60000);this.timer.unref();
  }
 }
 onModuleDestroy(){if(this.timer)clearInterval(this.timer)}
 private async tick(){
  if(this.running)return;this.running=true;
  try{
   for(let i=0;i<10;i++){
    const row=await this.db.withTx({roleContext:'auth'},async c=>(await c.query('SELECT * FROM care_claim_reminder()')).rows[0]);
    if(!row)break;
    const locale=row.locale as 'ar'|'fr'|'en';
    const subject={ar:'تذكير بموعدك',fr:'Rappel de rendez-vous',en:'Appointment reminder'}[locale];
    const body={ar:'لديك موعد خلال 24 ساعة. ادخل إلى حسابك في CliniFlow للاطلاع على التفاصيل.',fr:'Vous avez un rendez-vous dans les prochaines 24 heures. Connectez-vous à CliniFlow pour consulter les détails.',en:'You have an appointment within the next 24 hours. Sign in to CliniFlow to see the details.'}[locale];
    try{
     const current=await this.db.withTx({roleContext:'auth'},async c=>(await c.query('SELECT care_reminder_current($1,$2,$3,$4) AS ok',[row.aid,row.rev,row.uid,row.email])).rows[0]?.ok);
     if(!current)continue;
     const user=process.env.GMAIL_USER!.trim();
     const smtp=nodemailer.createTransport({host:'smtp.gmail.com',port:465,secure:true,auth:{user,pass:process.env.GMAIL_APP_PASSWORD!.replace(/\s/g,'')},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,disableFileAccess:true,disableUrlAccess:true});
     const sent=await smtp.sendMail({from:{name:'CliniFlow',address:user},to:row.email,subject:'CliniFlow · '+subject,text:body});
     if(sent.accepted.length)await this.db.withTx({roleContext:'auth'},async c=>{await c.query('SELECT care_finish_reminder($1,$2,$3)',[row.aid,row.rev,row.uid])});
    }catch{console.warn('CliniFlow reminder delivery failed. Check the configured mail service.')}
   }
  }catch{console.warn('CliniFlow reminder task unavailable.')}finally{this.running=false}
 }
}
