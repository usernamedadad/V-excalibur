import {isDeepStrictEqual} from 'node:util';
import type {SceneElement} from '../../../src/lib/excalidraw/native/design';
import type {Document} from './state';

// Ignore Excalidraw bookkeeping and browser-only default values.
function describe(e:SceneElement) {
  const fields:Record<string,unknown>={id:e.id,type:e.type};
  for(const k of ['x','y','width','height','angle','strokeColor','backgroundColor','strokeWidth','strokeStyle',
    'fillStyle','roughness','opacity','roundness','fontSize','fontFamily','textAlign','verticalAlign',
    'containerId','frameId','name','startBinding','endBinding','startArrowhead','endArrowhead','elbowed',
    'locked','groupIds','points','pressures','simulatePressure','scale','customData']){
    const v=e[k];
    if(v!=null&&(!Array.isArray(v)||v.length))fields[k]=v;
  }
  if(e.type==='text')fields.text=e.originalText??e.text;
  return fields;
}
// The browser can rebase a path to its first point on save without moving any ink.
function comparable(e:SceneElement){
  const fields=describe(e);
  const points=fields.points as number[][]|undefined;
  const round=(n:number)=>Math.round(n*1e5)/1e5;
  if(points?.length){
    const [x,y]=points[0];
    fields.x=Number(fields.x)+x;
    fields.y=Number(fields.y)+y;
    fields.points=points.map(([px,py])=>[round(px-x),round(py-y)]);
  }
  for(const key of ['x','y','width','height','angle'])
    if(typeof fields[key]==='number')fields[key]=round(fields[key]);
  return fields;
}
function brief(value:unknown){
  if(Array.isArray(value)&&value.length>12)
    return {count:value.length,samples:Array.from({length:12},(_,i)=>value[Math.round((value.length-1)*i/11)])};
  return value;
}
export function userDelta(base:Document,current:Document){
  const old=new Map(base.elements.map(e=>[e.id,comparable(e)]));
  const added=[],modified=[];
  for(const e of current.elements){
    const before=old.get(e.id),after=comparable(e);
    if(!before){added.push(e.id);continue;}
    old.delete(e.id);
    const fields:Record<string,unknown>={};
    for(const k of new Set([...Object.keys(before),...Object.keys(after)])){
      if(!isDeepStrictEqual(before[k],after[k]))
        fields[k]=[brief(before[k])??null,brief(after[k])??null];
    }
    if(Object.keys(fields).length)modified.push({id:e.id,fields});
  }
  const ids=new Set(current.elements.map(e=>e.id));
  const order=base.elements.filter(e=>ids.has(e.id)).map(e=>e.id);
  const inserted=new Set(added);
  return {added,modified,removed:[...old.values()].map(({id,type,text})=>({id,type,text})),
    reordered:current.elements.filter(e=>!inserted.has(e.id)).some((e,i)=>e.id!==order[i]),
    ...(isDeepStrictEqual(base.appState,current.appState)?{}:{background:[base.appState,current.appState]})};
}

export function outline(elements:SceneElement[]){
  return elements.map(e=>{
    const {id,type,x,y,width,height,text,strokeColor,backgroundColor,groupIds,containerId,frameId,locked,points,startBinding,endBinding,fontSize,angle}=describe(e);
    return {id,type,box:[x,y,width,height].map(n=>Math.round(Number(n)*10)/10),text,fontSize,
      strokeColor,backgroundColor:backgroundColor==='transparent'?undefined:backgroundColor,
      groupIds,containerId,frameId,locked:locked||undefined,angle:angle||undefined,
      points:brief(points),from:(startBinding as {elementId:string})?.elementId,to:(endBinding as {elementId:string})?.elementId};
  });
}
