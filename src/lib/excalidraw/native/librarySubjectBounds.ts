import type {SceneElement} from './design';
import type {NativeSkeleton} from './protocol';
import {resolveConnection} from './connection';
import {libraryInstanceId} from '../library/catalog';
import type {ArrowLabelLayout} from './arrowLabelRouting';

/** A grouped icon and its external caption are one subject. Extend only the
 * invisible binding anchor, never the artwork or the caption's coordinates. */
export function encloseLibraryCaptions(scene:SceneElement[],changes:NativeSkeleton[]) {
  const updates=new Map<string,SceneElement>();
  // A card owns its heading and body. Its interior marks must never
  // expand across the text column, even when they share a selection group.
  const interior = new Set(changes.flatMap(e=>e.contentSlots?.artwork ?? []));
  const icons=changes.filter(e=>e.type==='library' && !interior.has(e.id));
  const below=(caption:SceneElement,anchor:SceneElement)=>{
    const gap=Number(caption.y)-Number(anchor.y)-Number(anchor.height);
    const offset=Math.abs(Number(caption.x)+Number(caption.width)/2-Number(anchor.x)-Number(anchor.width)/2);
    return gap>=-2&&gap<=24&&offset<=Math.max(8,Math.min(Number(anchor.width)*.4,Number(caption.width)*.3));
  };
  for(const icon of icons){
    const anchor=scene.find(e=>e.id===icon.id);
    if(!anchor||anchor.type!=='rectangle'||anchor.strokeColor!=='transparent'||anchor.backgroundColor!=='transparent')continue;
    const group=icon.groupIds?.find(g=>icons.filter(e=>e.groupIds?.includes(g)).length===1);
    const nearby=scene.filter(e=>{
      const groups=Array.isArray(e.groupIds)?e.groupIds as string[]:[];
      return e.type==='text'&&!libraryInstanceId(e)
      &&!e.containerId&&String(e.text||'').length<=160&&!e.angle
      &&(group?groups.includes(group):!groups.length&&below(e,anchor)
        &&icons.filter(other=>{const a=scene.find(x=>x.id===other.id);return a&&below(e,a);}).length===1)
      &&Math.max(Number(anchor.x)-Number(e.x)-Number(e.width),Number(e.x)-Number(anchor.x)-Number(anchor.width),0)<=32
      &&Math.max(Number(anchor.y)-Number(e.y)-Number(e.height),Number(e.y)-Number(anchor.y)-Number(anchor.height),0)<=32;
    });
    if(!nearby.length||!group&&nearby.length!==1)continue;
    const all=[anchor,...nearby],x=Math.min(...all.map(e=>Number(e.x))),y=Math.min(...all.map(e=>Number(e.y)));
    const right=Math.max(...all.map(e=>Number(e.x)+Number(e.width))),bottom=Math.max(...all.map(e=>Number(e.y)+Number(e.height)));
    updates.set(icon.id,{...anchor,x,y,width:right-x,height:bottom-y});
  }
  return {elements:scene.map(e=>updates.get(e.id)||e),changed:new Set(updates.keys())};
}

/** Recompile affected endpoint geometry after the final caption measurements.
 * The SDK is not asked to remeasure/reflow the rest of the diagram again. */
export function refreshCaptionConnections(scene:SceneElement[],changes:NativeSkeleton[],changed:ReadonlySet<string>,layoutLabel:ArrowLabelLayout) {
  if(!changed.size)return scene;
  const nodes=new Map(scene.map(e=>[e.id,e])),updates=new Map<string,SceneElement>();
  for(const source of changes){
    const c=source.connection,arrow=nodes.get(source.id);
    if(!c||!arrow||!changed.has(c.start.id)&&!changed.has(c.end.id))continue;
    const geometry=resolveConnection(source.id,c,scene);
    const points=geometry.points,first:[number,number]=[geometry.x,geometry.y];
    const last:[number,number]=[geometry.x+points.at(-1)![0],geometry.y+points.at(-1)![1]];
    const binding=(old:unknown,port:typeof c.start,p:[number,number])=>{
      const n=nodes.get(port.id)!,vertical=port.side==='top'||port.side==='bottom',axis=vertical?0:1;
      const origin=Number(n[vertical?'x':'y']),size=Number(n[vertical?'width':'height']);
      const offset=(p[axis]-origin-size/2)/(size/2);
      return {...old as object,elementId:port.id,focus:offset*(port.side==='bottom'||port.side==='left'?-1:1),gap:1};
    };
    const updated={...arrow,x:geometry.x,y:geometry.y,points,
      width:Math.max(...points.map(p=>p[0]))-Math.min(...points.map(p=>p[0])),
      height:Math.max(...points.map(p=>p[1]))-Math.min(...points.map(p=>p[1])),
      startBinding:binding(arrow.startBinding,c.start,first),endBinding:binding(arrow.endBinding,c.end,last)};
    updates.set(arrow.id,updated);
    const text=scene.find(e=>e.type==='text'&&e.containerId===arrow.id);
    if(text){const label=layoutLabel(updated,text);if(label)updates.set(label.id,label);}
  }
  return scene.map(e=>updates.get(e.id)||e);
}
