import { readFileSync, statSync } from 'node:fs';
import { parse } from 'dotenv';
const fail=message=>{console.error('Preflight refused: '+message);process.exitCode=1};
try{
 const file=process.argv[2];
 if(!file)throw Error('provide the private .env.production path');
 if(process.platform!=='win32' && (statSync(file).mode & 0o077)!==0)throw Error('restrict the env file permissions to its owner (chmod 600)');
 const env=parse(readFileSync(file));
 const host=env.CLINIFLOW_HOST??'';
 if(!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host))throw Error('CLINIFLOW_HOST must be a bare lowercase public DNS hostname');
 const values=['POSTGRES_PASSWORD','APP_DB_PASSWORD','CSRF_SECRET','OTP_SECRET'].map(k=>env[k]??'');
 if(values.some(v=>!(/^[a-f0-9]{64,}$/i.test(v)))||new Set(values).size!==4)throw Error('use four distinct generated hex secrets, each at least 64 characters');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.GMAIL_USER??'')||!(/^[A-Za-z0-9]{16}$/.test((env.GMAIL_APP_PASSWORD??'').replace(/\s/g,''))))throw Error('set Gmail sender and its 16-character app password');
 if(env.REMINDERS_ENABLED&&!['true','false'].includes(env.REMINDERS_ENABLED))throw Error('REMINDERS_ENABLED must be true or false');
 if(Object.keys(env).some(k=>!['CLINIFLOW_HOST','POSTGRES_PASSWORD','APP_DB_PASSWORD','CSRF_SECRET','OTP_SECRET','GMAIL_USER','GMAIL_APP_PASSWORD','REMINDERS_ENABLED'].includes(k)))throw Error('remove extra environment settings');
 console.log('Production env shape passed. This does not verify Gmail, TLS, Docker or domain ownership.');
}catch(error){fail(error instanceof Error&&error.message.startsWith('ENOENT')?'env file not found':error instanceof Error&&error.message.startsWith('EACCES')?'env file not readable':error instanceof Error?error.message:'invalid configuration')}
