import type {SceneElement} from './design';
import type {NativeSkeleton} from './protocol';
import {libraryInstanceId} from '../library/instantiate';

type Box={x:number;y:number;right:number;bottom:number};
type Measure=(element:SceneElement)=>readonly number[];
const plainBounds:Measure=e=>[Number(e.x),Number(e.y),Number(e.x)+Number(e.width),Number(e.y)+Number(e.height)];
const closed=new Set(['rectangle','ellipse','diamond','library']);
const contains=(outer:Box,inner:Box)=>outer.x<=inner.x&&outer.y<=inner.y&&outer.right>=inner.right&&outer.bottom>=inner.bottom;
const overlap=(a:Box,b:Box)=>a.x<b.right&&b.x<a.right&&a.y<b.bottom&&b.y<a.bottom;
const shifted=(b:Box,dx:number,dy:number):Box=>({x:b.x+dx,y:b.y+dy,right:b.right+dx,bottom:b.bottom+dy});
function box(element:SceneElement,measure:Measure):Box|undefined{
 const [x,y,right,bottom]=measure(element);
 return [x,y,right,bottom].every(Number.isFinite)&&right>x&&bottom>y?{x,y,right,bottom}:undefined;
}

/** Additions may need room; a local edit never grants permission to reflow the
 * user's existing canvas. Move a complete NEW connected subject only. */
export function placeNewConnectedSubjects(scene:SceneElement[],declarations:readonly NativeSkeleton[],
 baseIds:ReadonlySet<string>,measure:Measure=plainBounds){
 const existingRefs=new Set([...baseIds,...scene.filter(e=>baseIds.has(e.id)).flatMap(e=>(e.groupIds||[]) as string[])]);
 const endpoints=new Set(declarations.flatMap(e=>[e.connection?.start.id,e.connection?.end.id,e.start?.id,e.end?.id].filter((id):id is string=>!!id)));
 const candidates=declarations.filter(e=>!baseIds.has(e.id)&&closed.has(e.type)&&endpoints.has(e.id)
  &&!e.children?.some(id=>existingRefs.has(id)));
 let result=scene;
 for(const subject of candidates){
  const root=result.find(e=>e.id===subject.id),rootBox=root&&box(root,measure);
  if(!root||!rootBox)continue;
  const owned=new Set([subject.id,...subject.children||[]]);
  const groups=new Set((root.groupIds||[]) as string[]);
  for(const element of result){
   if(baseIds.has(element.id)||element.type==='frame')continue;
   const definition=declarations.find(e=>e.id===element.id);
   const libraryPart=owned.has(libraryInstanceId(element)||'');
   const connector=['arrow','line'].includes(element.type)&&!libraryPart
    &&(definition?.connection||definition?.start||definition?.end||element.startBinding||element.endBinding);
   const bounds=box(element,measure);
   if(!connector&&(owned.has(String(element.containerId))||owned.has(libraryInstanceId(element)||'')
     ||(element.groupIds as string[]|undefined)?.some(id=>groups.has(id)||owned.has(id))||bounds&&contains(rootBox,bounds)))owned.add(element.id);
  }
  if([...owned].some(id=>baseIds.has(id)))continue;
  const members=result.filter(e=>owned.has(e.id)),boxes=members.flatMap(e=>box(e,measure)||[]);
  if(!boxes.length||!members.some(e=>Number(e.opacity??100)>0))continue;
  const bounds:Box={x:Math.min(...boxes.map(b=>b.x)),y:Math.min(...boxes.map(b=>b.y)),
   right:Math.max(...boxes.map(b=>b.right)),bottom:Math.max(...boxes.map(b=>b.bottom))};
  const obstacles=result.filter(e=>!owned.has(e.id)&&!e.isDeleted&&Number(e.opacity??100)>0
   &&!['line','arrow','frame'].includes(e.type)).flatMap(e=>box(e,measure)||[]);
  // An enclosing background is a valid place for a new subject. Its text and
  // existing peers remain independent obstacles; do not infer new ownership.
  const gap=16;
  const blocked=(candidate:Box)=>obstacles.some(other=>!contains(other,candidate)
   &&overlap({x:candidate.x-gap,y:candidate.y-gap,right:candidate.right+gap,bottom:candidate.bottom+gap},other));
  const collisions=obstacles.filter(other=>!contains(other,bounds)&&overlap(bounds,other));
  if(!collisions.length)continue;
  const offsets=collisions.flatMap(other=>[
   {dx:0,dy:other.bottom+gap-bounds.y},{dx:0,dy:other.y-gap-bounds.bottom},
   {dx:other.right+gap-bounds.x,dy:0},{dx:other.x-gap-bounds.right,dy:0},
  ]).sort((a,b)=>Math.abs(a.dx)+Math.abs(a.dy)-Math.abs(b.dx)-Math.abs(b.dy));
  const offset=offsets.find(({dx,dy})=>!blocked(shifted(bounds,dx,dy)));
  if(!offset)continue;
  result=result.map(e=>owned.has(e.id)?{...e,x:Number(e.x)+offset.dx,y:Number(e.y)+offset.dy}:e);
 }
 return result;
}
