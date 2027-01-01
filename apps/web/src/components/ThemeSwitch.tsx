'use client';
import {useEffect,useState} from 'react';
import {Moon,Sun} from 'lucide-react';
import type {Locale} from '@cliniflow/contracts';
export function ThemeSwitch({locale}:{locale:Locale}){
 const [dark,setDark]=useState(false);
 useEffect(()=>{try{const enabled=localStorage.getItem('cliniflow-theme')==='dark';setDark(enabled);document.documentElement.dataset.theme=enabled?'dark':'light'}catch{/* Storage may be unavailable; keep the current in-memory theme. */}},[]);
 const title=dark?{ar:'الوضع النهاري',fr:'Mode clair',en:'Light mode'}[locale]:{ar:'الوضع الليلي',fr:'Mode sombre',en:'Dark mode'}[locale];
 return <button type="button" className="cf-btn cf-btn-secondary cf-btn-sm care-theme-toggle" aria-label={title} title={title} aria-pressed={dark} onClick={()=>{const next=!dark;setDark(next);document.documentElement.dataset.theme=next?'dark':'light';try{localStorage.setItem('cliniflow-theme',next?'dark':'light')}catch{/* Storage may be unavailable; keep the current in-memory theme. */}}}>{dark?<Sun size={19}/>:<Moon size={19}/>}</button>
}
