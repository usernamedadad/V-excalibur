"use client";
import {useSyncExternalStore} from 'react';
import Image from 'next/image';

const motionQuery='(prefers-reduced-motion: reduce)';
function subscribe(listener:()=>void){
 const media=matchMedia(motionQuery);media.addEventListener('change',listener);
 return()=>media.removeEventListener('change',listener);
}
const reducedMotion=()=>matchMedia(motionQuery).matches;
const serverSnapshot=()=>true;

/** SVG runs in the browser's image context, without inline markup or video UI. */
export default function ExampleMedia({preview,animation,alt,className=''}:{preview:string;animation?:string;alt:string;className?:string}){
 const reduce=useSyncExternalStore(subscribe,reducedMotion,serverSnapshot);
 return <Image className={className} src={animation&&!reduce?animation:preview} width={1040} height={680} alt={alt} unoptimized/>;
}
