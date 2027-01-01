import { Suspense } from 'react';
import { isSupportedLocale, t } from '@cliniflow/contracts';
import { notFound } from 'next/navigation';
import { AuthAccess } from '@/components/AuthAccess';
export default async function Page({params}:{params:Promise<{lang:string}>}){
 const {lang}=await params;
 if(!isSupportedLocale(lang))notFound();
 return <Suspense fallback={<p role="status">{t(lang,'loading')}</p>}><AuthAccess locale={lang} active="recovery"/></Suspense>;
}
