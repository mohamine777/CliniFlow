// Never send a real email. This hook captures synthetic test messages in a temporary file.
import fs from 'node:fs';
import mail from 'nodemailer';
if (!process.env.AUDIT_MAIL_FILE) throw Error('Missing audit mail capture file');
mail.createTransport=()=>({sendMail:async message=>{
 fs.appendFileSync(process.env.AUDIT_MAIL_FILE,JSON.stringify(message)+'\n',{mode:0o600});
 return {accepted:['synthetic@example.test']};
}});
