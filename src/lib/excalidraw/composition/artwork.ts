import type {SceneElement} from '../native/design';
import type {NativeSkeleton} from '../native/protocol';
import type {Box} from './layout';
import {subjectGroup,type CompositionSubject} from './plan';

export function subjectArtworkSize(presentation:CompositionSubject['presentation']){
  return presentation==='bar'?{width:46,height:46}:{width:112,height:88};
}

export function placeArtwork(elements:SceneElement[],bounds:readonly number[],box:Box,subjectId:string):SceneElement[]{
  const [left,top,right,bottom]=bounds,width=right-left,height=bottom-top;
  if(!(width>0&&height>0))return [];
  const scale=Math.min(box.width/width,box.height/height),x=box.x+(box.width-width*scale)/2,y=box.y+(box.height-height*scale)/2;
  return elements.map(e=>({...e,x:x+(Number(e.x)-left)*scale,y:y+(Number(e.y)-top)*scale,
    width:Number(e.width)*scale,height:Number(e.height)*scale,
    ...(e.type==='text'?{fontSize:Number(e.fontSize)*scale}:{}),
    ...(Array.isArray(e.points)?{points:(e.points as number[][]).map(p=>p.map(v=>v*scale))}:{}),
    groupIds:[...new Set([...(Array.isArray(e.groupIds)?e.groupIds:[]),subjectGroup(subjectId)])],
    customData:{...e.customData as object,nativeSubject:{id:subjectId,role:'artwork'}},
  }));
}

export function subjectArtwork(changes:Iterable<NativeSkeleton>,id:string,name:string){
  return [...changes].filter(e=>e.groupIds?.includes(subjectGroup(id)))
    .filter(e=>e.type!=='text'||String(e.text).trim()!==name.trim());
}
