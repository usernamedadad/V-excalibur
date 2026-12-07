"use client";

import {useEffect,useState} from 'react';

export const QUICK_GUIDE_SEEN_KEY='v-excalibur:quick-guide-seen';
let dismissedInSession=false;

function hasSeenGuide(){
  if(dismissedInSession)return true;
  try{return localStorage.getItem(QUICK_GUIDE_SEEN_KEY)==='1';}
  catch{return false;}
}

export function useQuickGuide(enabled:boolean){
  const [open,setOpen]=useState(false);
  const [view,setView]=useState<'guide'|'support'>('guide');
  useEffect(()=>{
    if(enabled&&new URL(window.location.href).searchParams.get('settings')!=='model'&&!hasSeenGuide())setOpen(true);
  },[enabled]);
  const changeOpen=(value:boolean)=>{
    if(!value){
      dismissedInSession=true;
      try{localStorage.setItem(QUICK_GUIDE_SEEN_KEY,'1');}catch{/* Keep the session usable if storage is unavailable. */}
    }
    setOpen(value);
  };
  const show=(next:'guide'|'support')=>{setView(next);setOpen(true);};
  return {open,view,changeOpen,show};
}
