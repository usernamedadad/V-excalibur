import {LiveError,type Document} from './state';
import type {SceneElement} from '../../../src/lib/excalidraw/native/design';

const kind=new Set(['rectangle','ellipse','diamond']);
export const normalizeNodeLabel=(value:string)=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
// Binding order describes the stroke. Arrowheads determine the direction.
// A connector without heads carries no direction, so traverse it both ways.
export function canvasConnections(elements:readonly SceneElement[]){
  return elements.flatMap(e=>{
    if(e.isDeleted||e.type!=='arrow')return [];
    const start=(e.startBinding as {elementId?:string}|null)?.elementId;
    const end=(e.endBinding as {elementId?:string}|null)?.elementId;
    if(!start||!end)return [];
    const reverse=!!e.startArrowhead&&!e.endArrowhead;
    return [{id:e.id,a:reverse?end:start,b:reverse?start:end,both:!!e.startArrowhead===!!e.endArrowhead}];
  });
}
export function canvasNodes(scene:Document){
  const shapes=scene.elements.filter(e=>kind.has(e.type)&&!e.isDeleted);
  const byId=new Map(scene.elements.map(e=>[e.id,e]));
  const labels=new Map<string,SceneElement[]>();
  const arrows=new Map<string,string[]>();
  for(const e of scene.elements){
    if(e.isDeleted)continue;
    if(e.type==='text'&&typeof e.containerId==='string'&&typeof e.text==='string'&&e.text.trim()){
      const bucket=labels.get(e.containerId)??[]; bucket.push(e);labels.set(e.containerId,bucket);
    }
  }
  const connect=(a:string,b:string)=>{
    const bucket=arrows.get(a)??[];bucket.push(b);arrows.set(a,bucket);
  };
  const connected=new Set<string>();
  for(const {a,b,both} of canvasConnections(scene.elements)){
    connected.add(a);connected.add(b);
    connect(a,b);
    if(both)connect(b,a);
  }
  return shapes.map(e=>{
    let texts=labels.get(e.id)??[];
    if(!texts.length) texts=(Array.isArray(e.boundElements)?e.boundElements:[]).flatMap(ref=>{
      const label=byId.get(ref.id);return label?.type==='text'&&!label.isDeleted&&typeof label.text==='string'&&label.text.trim()?[label]:[];
    });
    const tagged=Boolean((e.customData as {vExLiveAnchor?:boolean}|undefined)?.vExLiveAnchor);
    const titleId=(e.customData as {vExLiveTitleId?:string}|undefined)?.vExLiveTitleId;
    const title=titleId && byId.get(titleId);
    const g=new Set(Array.isArray(e.groupIds)?e.groupIds:[]);
    if(tagged && title && title.type==='text' && !title.isDeleted && typeof title.text==='string'
      && Array.isArray(title.groupIds) && title.groupIds.some(id=>g.has(id))) texts=[title];
    if(!texts.length&&tagged&&g.size){
      const grouped=scene.elements.filter(t=>t.type==='text'&&!t.isDeleted&&typeof t.text==='string'&&t.text.trim()&&Array.isArray(t.groupIds)&&t.groupIds.some(id=>g.has(id)));
      if(grouped.length===1)texts=grouped;
    }
    return {id:e.id,type:e.type,label:texts.map(t=>String(t.originalText??t.text)).join(' / '),
      textIds:texts.map(t=>t.id),x:Math.round(Number(e.x)),y:Math.round(Number(e.y)),locked:Boolean(e.locked),
      source:tagged?'agent':'native',connectsTo:arrows.get(e.id)??[]};
  }).filter(e=>e.label||e.source==='agent'||connected.has(e.id));
}
export function findCanvasNode(scene:Document,label:string,id?:string){
  if(id){
    const exact=scene.elements.find(e=>e.id===id&&kind.has(e.type)&&!e.isDeleted&&!e.locked);
    if(exact)return exact;
    throw new LiveError('anchor-not-found','That shape is missing or locked in the latest canvas.',422);
  }
  const matches=canvasNodes(scene).filter(e=>e.label&&normalizeNodeLabel(e.label)===normalizeNodeLabel(label));
  if(matches.length!==1)throw new LiveError(matches.length?'anchor-ambiguous':'anchor-not-found',
    matches.length?'Several boxes have that exact label. Provide the intended shape ID or ask the user.':'No shape with that exact label exists in the latest canvas. Ask which box to use.',422);
  if(matches[0].locked)throw new LiveError('anchor-locked','The named shape is locked.',422);
  return scene.elements.find(e=>e.id===matches[0].id)!;
}
