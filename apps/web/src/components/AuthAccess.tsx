'use client';
import {useEffect,useRef} from 'react';
import {useRouter} from 'next/navigation';
import type {Locale} from '@cliniflow/contracts';
import {useAuth} from './AuthProvider';
import {LoginClient} from './LoginClient';
import {RegisterClient} from './RegisterClient';
import {Recovery} from './Recovery';
import {GuestPage} from './SessionLinks';

export function AuthAccess({locale,active}:{locale:Locale;active:'login'|'register'|'recovery'}){
 const {session,loading}=useAuth();
 const router=useRouter();
 const wasGuest=useRef(false);
 useEffect(()=>{
   if(loading)return;
   if(!session){wasGuest.current=true;return;}
   if(active==='recovery'&&wasGuest.current)router.replace('/'+locale+'/'+(session.memberships.length?'admin':'visits'));
 },[active,locale,loading,session,router]);
 const copy={
  ar:{title:'حساب المريض والعيادة',sub:'سجّل الدخول أو أنشئ حسابك أو استعد كلمة المرور.'},
  fr:{title:'Accès patient et clinique',sub:'Connectez-vous, créez votre compte ou réinitialisez votre mot de passe.'},
  en:{title:'Patient and clinic access',sub:'Sign in, create your account or reset your password.'},
 }[locale];
 const content=<div className="emerald-auth" data-active={active}>
   <header className="emerald-auth-heading"><h1>{copy.title}</h1><p>{copy.sub}</p></header>
   <div className="emerald-auth-grid">
      {(!session||active!=='recovery')&&<section className="emerald-auth-card" data-auth="login"><LoginClient locale={locale}/></section>}
      {(!session||active!=='recovery')&&<section className="emerald-auth-card" data-auth="register"><RegisterClient locale={locale}/></section>}
      <section className="emerald-auth-card" data-auth="recovery"><Recovery locale={locale}/></section>
   </div>
 </div>;
 return active==='recovery'?content:<GuestPage locale={locale} login={active==='login'}>{content}</GuestPage>;
}
