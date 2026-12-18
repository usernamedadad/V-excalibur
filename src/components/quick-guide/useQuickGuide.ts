'use client';
import {useEffect,useState} from 'react';

const seenKey='v-excalibur:quick-guide-seen';
let seenInTab=false;

export function useQuickGuide(home:boolean){
  const [guide,setGuide]=useState<'guide'|'support'|null>(null);
  useEffect(()=>{
    if(!home||seenInTab)return;
    const params=new URLSearchParams(location.search);
    if(params.has('settings')||params.has('template'))return;
    try{if(localStorage.getItem(seenKey)==='1')return;}catch{/* Session-only fallback. */}
    setGuide('guide');
  },[home]);
  function change(next:typeof guide){
    if(next===null&&guide==='guide'){
      seenInTab=true;
      try{localStorage.setItem(seenKey,'1');}catch{/* Do not block drawing. */}
    }
    setGuide(next);
  }
  return [guide,change] as const;
}
