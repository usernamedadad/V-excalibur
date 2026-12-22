import {prepareArtwork} from '../prepareArtwork';
import {randomInt} from 'node:crypto';
import {z} from 'zod';
import type {SceneElement} from '../../../src/lib/excalidraw/native/design';
import {liveErrorMessage,type LiveRenderer} from './renderAdapter';
import {documentOf,LiveError,type Document} from './state';

const id=z.string().min(1).max(200);
const number=z.number().finite().min(-1e6).max(1e6);
const color=z.string().regex(/^(#[0-9a-f]{6}|transparent)$/i);
const patch=z.object({id,text:z.string().trim().min(1).max(16000).optional(),
  x:number.optional(),y:number.optional(),dx:number.optional(),dy:number.optional(),
  width:number.positive().optional(),height:number.positive().optional(),angle:number.optional(),
  strokeColor:color.optional(),backgroundColor:color.optional(),strokeWidth:number.positive().optional(),
  strokeStyle:z.enum(['solid','dashed','dotted']).optional(),fillStyle:z.enum(['solid','hachure','cross-hatch','zigzag']).optional(),
  opacity:z.number().min(0).max(100).optional(),roughness:z.number().min(0).max(3).optional(),
  from:id.optional(),to:id.optional(),groupIds:z.array(id).max(100).optional(),
  points:z.array(z.array(number).length(2)).min(2).max(16000).optional()
}).strict().refine(p=>Object.keys(p).length>1);
export const operations={
  changes:z.array(patch).max(500).optional().describe('Copy full live IDs verbatim from canvas_read, including prefixes. dx/dy translate, from/to reconnect an arrow to shape IDs. Change text by its text ID.'),
  add:z.array(z.record(z.string(),z.unknown())).max(500).optional().describe('New scene_create elements (including library by name) at absolute x,y with fresh id,type. Shapes need width,height. Text needs text. Line/arrow points relative to x,y. Bound arrow: {id,type:"arrow",from,to}.'),
  remove:z.array(id).max(500).optional().describe('IDs to delete with bound labels and incident arrows.'),
  background:z.string().regex(/^#[0-9a-f]{6}$/i).optional()
};
type Batch=z.infer<z.ZodObject<typeof operations>>;
function reject(message:string):never{throw new LiveError('invalid-edit',message,422);}
function target(e:SceneElement,k:string){return (e[k] as {elementId?:string})?.elementId;}
function endpoints(e:SceneElement){return [target(e,'startBinding'),target(e,'endBinding')];}
function bounds(points:number[][]){
  const span=(axis:number)=>Math.max(...points.map(p=>p[axis]))-Math.min(...points.map(p=>p[axis]));
  return {width:span(0),height:span(1)};
}

export async function editScene(base:Document,batch:Batch,render:LiveRenderer){
  const {changes=[],remove=[],add=[],background}=batch;
  const original=new Map(base.elements.map(e=>[e.id,e]));
  const active=new Map(original);
  const deleted=new Set(remove);
  const actions=new Map(changes.map(p=>[p.id,p]));
  if(actions.size!==changes.length||(!changes.length&&!add.length&&!remove.length&&!background))
    reject('Supply at least one operation and combine changes for the same ID.');
  for(const key of deleted)if(!original.has(key))reject('Unknown removal ID.');
  // Follow ownership, never infer deletion from proximity or shared groups.
  for(const type of ['arrow','text'])for(const e of original.values()){
    if(type!==e.type)continue;
    const change=actions.get(e.id);
    const [start,end]=endpoints(e);
    const remaining=[change?.from??start,change?.to??end];
    if(deleted.has(String(e.containerId??''))||remaining.some(v=>v&&deleted.has(v)))deleted.add(e.id);
  }
  for(const key of deleted)active.delete(key);
  const routes=new Map<string,Record<string,unknown>>();
  const moved=new Set<string>();
  const text:SceneElement[]=[];
  for(const [key,p] of actions){
    const e=active.get(key);
    if(!e||e.locked)reject('Use existing unlocked IDs only.');
    const {id,dx,dy,from,to,points,...props}=p;
    if((dx!=null&&p.x!=null)||(dy!=null&&p.y!=null))reject('Use relative or absolute position per axis.');
    const next={...e,...props,x:p.x??Number(e.x)+(dx??0),y:p.y??Number(e.y)+(dy??0)} as SceneElement;
    if(p.text!==undefined){
      if(e.type!=='text')reject('Use the text element ID.');
      text.push({id,type:'text',x:next.x,y:next.y,text:p.text});
    }
    if(points){
      if(!['line','arrow','freedraw'].includes(e.type)||points[0].some(Boolean)||endpoints(e).some(Boolean))
        reject('Points need an unbound path and start at [0,0].');
      Object.assign(next,{points,...bounds(points)},e.type==='freedraw'?{pressures:[],simulatePressure:true,lastCommittedPoint:null}:{});
    }
    if(['x','y','width','height','angle'].some(k=>next[k]!==e[k])){
      if(Array.isArray(e.points)&&(p.width||p.height))reject('Resize paths by editing points.');
      if(endpoints(e).some(Boolean))reject('Reconnect bound arrows using from/to.');
      moved.add(key);
    }
    if(from||to){
      if(e.type!=='arrow')reject('Reconnect arrows only.');
      routes.set(key,{id,type:'arrow',from:from??endpoints(e)[0],to:to??endpoints(e)[1]});
    }
    active.set(key,next);
  }
  for(const e of active.values()){
    if(e.frameId&&deleted.has(String(e.frameId)))active.set(e.id,{...e,frameId:null});
    if(e.type==='arrow'&&endpoints(e).some(v=>v&&moved.has(v))&&!routes.has(e.id)){
      const [from,to]=endpoints(e);
      if(!from||!to)reject('Supply both endpoints for a partially bound arrow before moving its target.');
      routes.set(e.id,{id:e.id,type:'arrow',from,to});
    }
  }
  const fresh=new Set<string>(),shapes=[];
  for(const item of add){
    const key=id.parse(item.id);
    if(original.has(key)||fresh.has(key))reject('Use unique new IDs.');
    fresh.add(key);
    if(item.type==='arrow'&&(item.from||item.to))routes.set(key,item);
    else shapes.push(item);
  }
  // Keep the renderer scoped. Never take its normalization of unrelated originals.
  if(text.length){
    const out=await render(base.elements,text.map(t=>t.id),text).catch(liveErrorMessage);
    for(const t of text){
      const r=out.find(e=>e.id===t.id);
      if(!r||r.originalText!==t.text)reject('Could not apply the requested text.');
      Object.assign(active.get(t.id)!,{text:r.text,originalText:t.text,width:r.width,height:r.height});
    }
  }
  if(shapes.length){
    const additions=prepareArtwork('',shapes,{repairDuplicateIds:false,validateComplete:false});
    const out=await render([],[],additions.shapes).catch(liveErrorMessage);
    if(!out.length)reject('No new shapes were rendered.');
    for(const e of out){
      if(original.has(e.id)||active.has(e.id)||routes.has(e.id))reject('Generated ID collision.');
      active.set(e.id,e);
    }
  }
  const detached=new Set([...deleted,...routes.keys()]);
  for(const e of active.values()){
    if(Array.isArray(e.boundElements)&&e.boundElements.some(b=>detached.has(b.id)))
      active.set(e.id,{...e,boundElements:e.boundElements.filter(b=>!detached.has(b.id))});
  }
  if(routes.size){
    const records=Array.from(routes.values(),({from,to,...rest})=>{
      if(![from,to].every(k=>typeof k==='string'&&['rectangle','diamond','ellipse'].includes(active.get(k)?.type||''))||from===to)
        reject('Use two different shape IDs for arrow endpoints.');
      return {...rest,connection:{start:{id:from},end:{id:to}}};
    });
    const out=await render([...active.values()].filter(e=>!routes.has(e.id)&&!routes.has(String(e.containerId))),[],records).catch(liveErrorMessage);
    for(const [key,{from,to}] of routes){
      const r=out.find(e=>e.id===key);
      if(!r||endpoints(r)[0]!==from||endpoints(r)[1]!==to)reject('Could not route this connection.');
      const prev=active.get(key);
      active.set(key,prev?{...prev,x:r.x,y:r.y,width:r.width,height:r.height,points:r.points,
        angle:r.angle,startBinding:r.startBinding,endBinding:r.endBinding,elbowed:r.elbowed,fixedSegments:null}:r);
      for(const k of [String(from),String(to)]){
        const e=active.get(k)!;
        active.set(k,{...e,boundElements:[...(Array.isArray(e.boundElements)?e.boundElements:[]),{id:key,type:'arrow'}]});
      }
    }
  }
  for(const e of active.values()){
    const parent=active.get(String(e.containerId));
    if(!parent||!original.has(e.id)||(!moved.has(parent.id)&&!routes.has(parent.id)&&!actions.get(e.id)?.text))continue;
    const pts=parent.points as number[][]|undefined;
    const mid=(axis:number)=>pts?(pts[Math.floor((pts.length-1)/2)][axis]+pts[Math.floor(pts.length/2)][axis])/2:Number(parent[axis?'height':'width'])/2;
    active.set(e.id,{...e,x:Number(parent.x)+mid(0)-Number(e.width)/2,y:Number(parent.y)+mid(1)-Number(e.height)/2});
  }
  for(const e of original.values()){
    const next=active.get(e.id);
    if(e===next)continue;
    if(e.locked)reject('This change would affect a locked element.');
    if(next)Object.assign(next,{version:Number(e.version||0)+1,versionNonce:randomInt(1,2147483647),updated:Date.now()});
  }
  return documentOf([...active.values()],background??base.appState.viewBackgroundColor);
}
