import {randomBytes,randomInt} from 'node:crypto';
import {z} from 'zod';
import type {Graph} from '../illustrate';
import type {SceneElement} from '../../../src/lib/excalidraw/native/design';
import {liveErrorMessage, type LiveRenderer} from './renderAdapter';
import {documentOf, LiveError, type Document} from './state';

const key=z.string().min(1).max(120);
const color=z.string().regex(/^#[0-9a-f]{6}$/i);
export const links=z.array(z.object({
  from:key.describe('Existing element ID in the live canvas. Use a native edge endpoint from canvas_read.'),
  to:z.string().regex(/^[A-Za-z0-9][a-zA-Z0-9-]{0,45}$/).describe('Node ID inside this new graph.'),
  label:z.string().trim().max(60).optional(),
  reverse:z.boolean().optional(),
}).strict()).max(8);
export const edits=z.array(z.object({id:key,
  text:z.string().trim().min(1).max(1000).optional(), strokeColor:color.optional(), backgroundColor:color.optional(),
}).strict().refine(value=>Boolean(value.text||value.strokeColor||value.backgroundColor),'Specify a text or color change.')).min(1).max(20);

function changed(e:SceneElement) {
  return {...e,version:Number(e.version||0)+1,versionNonce:randomInt(1,2_147_483_647),updated:Date.now()};
}
function endId(arrow:SceneElement, key:'startBinding'|'endBinding') {
  return (arrow[key] as {elementId?:string}|null)?.elementId;
}
function rects(items:SceneElement[]) {
  return items.map(e=>{
    const x=Number(e.x),y=Number(e.y);
    const points=Array.isArray(e.points)?e.points as number[][]:[];
    const pointsX=points.map(p=>p[0]),pointsY=points.map(p=>p[1]);
    return {left:x+Math.min(0,...pointsX),right:x+Math.max(Number(e.width)||0,0,...pointsX),
      top:y+Math.min(0,...pointsY),bottom:y+Math.max(Number(e.height)||0,0,...pointsY)};
  });
}

export type Placement = {shape:SceneElement; side:'right'|'left'|'above'|'below'};

function appendFragment(base:Document,graph:Graph,part:SceneElement[], placement?:Placement) {
  const prefix='mcp-'+randomBytes(6).toString('hex')+'-';
  const ids=new Map(part.map(element=>[element.id,prefix+element.id]));
  const rename=(id:unknown)=>typeof id==='string'?(ids.get(id)??prefix+id):id;
  const source=rects(part),existing=rects(base.elements);
  let dx=existing.length?Math.min(...existing.map(e=>e.left))-Math.min(...source.map(e=>e.left)):0;
  let dy=existing.length?Math.max(...existing.map(e=>e.bottom))-Math.min(...source.map(e=>e.top))+115:0;
  if(placement){
    const [anchor]=rects([placement.shape]);
    const minX=Math.min(...source.map(e=>e.left)),maxX=Math.max(...source.map(e=>e.right));
    const minY=Math.min(...source.map(e=>e.top)),maxY=Math.max(...source.map(e=>e.bottom));
    const {side}=placement,gap=100;
    dx=side==='right'?anchor.right+gap-minX:side==='left'?anchor.left-gap-maxX:(anchor.left+anchor.right-minX-maxX)/2;
    dy=side==='below'?anchor.bottom+gap-minY:side==='above'?anchor.top-gap-maxY:(anchor.top+anchor.bottom-minY-maxY)/2;
    const obstacles=rects(base.elements.filter(e=>!['arrow','line','freedraw'].includes(e.type)));
    const occupied=()=>obstacles.some(e=>minX+dx<e.right+18&&maxX+dx>e.left-18&&minY+dy<e.bottom+18&&maxY+dy>e.top-18);
    const horizontal=side==='right'||side==='left', sign=side==='left'||side==='above'?-1:1;
    for(let i=0;i<16&&occupied();i++){
      if(horizontal) dx+=sign*(maxX-minX+70); else dy+=sign*(maxY-minY+70);
    }
    if(occupied())throw new LiveError('placement-obstructed','No clear space on the requested side. Try another side or move a nearby shape.',422);
  }
  const anchors=graph.nodes.map((node,i)=>{
    const key=graph.style==='cards'?node.id:'nc-n'+i;
    return {nodeId:node.id,label:node.label,elementId:ids.get(key)};
  });
  const titles=new Map(anchors.map(({elementId,nodeId},i)=>[
    elementId, ids.get(graph.style==='cards'?nodeId+'__card_title':'nc-caption-n'+i)
  ]));
  const items=part.map((original):SceneElement=>{
    const out:SceneElement={...original,id:ids.get(original.id)!,x:Number(original.x)+dx,y:Number(original.y)+dy,
      groupIds:Array.isArray(original.groupIds)?original.groupIds.map(group=>prefix+group):[],index:null};
    for(const key of ['frameId','containerId']) if(typeof original[key]==='string')out[key]=rename(original[key]);
    if(Array.isArray(original.boundElements))out.boundElements=original.boundElements.map(ref=>({...ref,id:rename(ref.id)}));
    for(const key of ['startBinding','endBinding'] as const) {
      const binding=original[key] as {elementId?:string}|null;
      if(binding?.elementId)out[key]={...binding,elementId:rename(binding.elementId)};
    }
    const meta={...(original.customData as Record<string,unknown>|undefined)};
    // A native scene can contain several independent generated sections; none
    // is a replacement composition for the whole shared drawing.
    delete meta.nativeComposition;
    const instance=meta.autoFlowLibrary as {instanceId?:string}|undefined;
    if(instance?.instanceId)meta.autoFlowLibrary={...instance,instanceId:rename(instance.instanceId)};
    const caption=meta.autoFlowConnectorCaption as {arrowId?:string}|undefined;
    if(caption?.arrowId)meta.autoFlowConnectorCaption={...caption,arrowId:rename(caption.arrowId)};
    if(titles.has(out.id)){
      meta.vExLiveAnchor=true;
      meta.vExLiveTitleId=titles.get(out.id);
    }
    out.customData=meta;
    return out;
  });
  return {anchors,items};
}

export async function appendGraph(base:Document,graph:Graph,part:SceneElement[],
  attach:z.infer<typeof links>,render:LiveRenderer,placement?:Placement) {
  const {anchors,items}=appendFragment(base,graph,part,placement);
  const elements=[...base.elements,...items];
  if(!attach.length)return {scene:documentOf(elements,base.appState.viewBackgroundColor),anchors};
  const before=new Map(base.elements.map(e=>[e.id,e]));
  const connections=attach.map(({from,to,label,reverse})=>{
    const start=before.get(from);
    const end=anchors.find(anchor=>anchor.nodeId===to)?.elementId;
    if (!start || !end || !['rectangle','ellipse','diamond'].includes(start.type) || start.locked)
      throw new LiveError('invalid-attachment','Attach a new node to an existing unlocked shape or node anchor.',422);
    return {id:'bridge-'+randomBytes(10).toString('hex'), start:reverse?end:from,end:reverse?from:end,label};
  });
  const byId=new Map(elements.map(e=>[e.id,e]));
  const records:Record<string,unknown>[]=connections.flatMap(({id,start,end,label})=>{
    const from=byId.get(start)!,to=byId.get(end)!;
    const center=(a:SceneElement,field:'x'|'y')=>Number(a[field])+Number(a[field==='x'?'width':'height'])/2;
    const arrow={id,type:'arrow',strokeColor:'#435f9b',strokeWidth:2.1,roughness:.65,
      connection:{start:{id:start},end:{id:end}}};
    // Separate the label during placement. Bind it explicitly after the existing
    // router has produced the new path, without accepting rewrites of old elements.
    return label?[arrow,{id:id+'__label',type:'text',x:(center(from,'x')+center(to,'x'))/2,
      y:(center(from,'y')+center(to,'y'))/2,text:label,fontSize:15,strokeColor:'#435f9b'}]:[arrow];
  });
  const rendered=await render(elements,[],records).catch(liveErrorMessage);
  const produced=new Map(rendered.map(e=>[e.id,e]));
  const added=connections.flatMap(({id,start,end,label})=>{
    const arrow=produced.get(id);
    if(!arrow||endId(arrow,'startBinding')!==start||endId(arrow,'endBinding')!==end)
      throw new LiveError('attachment-not-routed','Could not route a bound line between these shapes without changing other content.',422);
    if(!label)return [arrow];
    const caption=produced.get(id+'__label');
    if(!caption)throw new LiveError('caption-not-rendered','Could not add the native connector label.',422);
    return [{...arrow,boundElements:[{id:caption.id,type:'text'}]}, {...caption,containerId:id,
      textAlign:'center',verticalAlign:'middle'}];
  });
  const merged=elements.map(e=>{
    const refs=connections.filter(link=>link.start===e.id||link.end===e.id);
    if(!refs.length)return e;
    const bound=Array.isArray(e.boundElements)?e.boundElements:[];
    return changed({...e,boundElements:[...bound,...refs.map(item=>({id:item.id,type:'arrow'}))]});
  });
  return {scene:documentOf([...merged,...added],base.appState.viewBackgroundColor),anchors};
}

export async function editScene(base:Document,changes:z.infer<typeof edits>,render:LiveRenderer) {
  const before=new Map(base.elements.map(e=>[e.id,e]));
  if(new Set(changes.map(edit=>edit.id)).size!==changes.length)
    throw new LiveError('duplicate-edit','Provide individual, unique target IDs.',422);
  for(const edit of changes){
    const e=before.get(edit.id);
    if(!e || e.locked || (edit.text!==undefined&&e.type!=='text'))
      throw new LiveError('invalid-edit','Use existing unlocked element IDs; text changes require a text element.',422);
  }
  const text=changes.filter(edit=>edit.text!==undefined);
  let rendered=new Map<string,SceneElement>();
  if(text.length){
    const elements=await render(base.elements,text.map(edit=>edit.id),text.map(edit=>{
      const element=before.get(edit.id)!;
      return {type:'text',id:edit.id,x:Number(element.x),y:Number(element.y),text:edit.text};
    })).catch(liveErrorMessage);
    rendered=new Map(elements.map(e=>[e.id,e]));
  }
  const actions=new Map(changes.map(edit=>[edit.id,edit]));
  const edited=base.elements.map(e=>{
    const edit=actions.get(e.id);
    if(!edit)return e;
    const patch:Record<string,unknown>={};
    if(edit.text!==undefined){
      const text=rendered.get(e.id);
      if(!text||text.originalText!==edit.text)
        throw new LiveError('text-not-applied','The edit could not be applied without affecting protected elements.',422);
      Object.assign(patch,{text:text.text,originalText:edit.text,width:text.width,height:text.height});
    }
    if(edit.strokeColor)patch.strokeColor=edit.strokeColor;
    if(edit.backgroundColor)patch.backgroundColor=edit.backgroundColor;
    return changed({...e,...patch});
  });
  return documentOf(edited,base.appState.viewBackgroundColor);
}
