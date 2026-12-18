import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { workspace } from "../../local/database";
import type { SceneElement } from "../native/design";
import { measuredLibraryBounds, type LibraryBounds } from "./measuredBounds";
import { harmonizeLibraryParts, type MaterialStyle } from './harmonize';
import { libraryInstanceSource } from './visibleArtwork';
import { withoutCatalogCaptions } from './catalogCaptions';
import { catalogItems } from './catalog';
import { materialPolicy } from './curation';
import {builtinDefinition,prepareBuiltinItem} from './builtinSelection';
import {archivedBuiltin} from './load';
export interface LibraryPlacement extends MaterialStyle {id:string;libraryItemId?:string;x:number;y:number;width?:number;height?:number;groupIds?:string[];frameId?:string|null;opacity?:number}
export function expandLibraryElements(placement:LibraryPlacement,elements:readonly ExcalidrawElement[],bounds:LibraryBounds) {
  const p=placement;
  if(!elements.length)throw new Error("素材为空");
  const [x,y,right,bottom]=bounds;
  const width=right-x,height=bottom-y;
  const scale=Math.min(Number(p.width)/width,Number(p.height)/height);
  if(!Number.isFinite(scale)||scale<=0)throw new Error("素材尺寸无效");
  const idMap=new Map(elements.map((e,i)=>[e.id,`${p.id}__part_${i}`]));
  const groups=new Map<string,string>();
  // Excalidraw stores groups from inner to outer and selects the last group.
  const groupIds=[`${p.id}__instance`,...(p.groupIds||[])];
  const offsetX=p.x+(Number(p.width)-width*scale)/2,offsetY=p.y+(Number(p.height)-height*scale)/2;
  const parts=elements.map(e=>{
    const value=structuredClone(e) as unknown as SceneElement;
    value.id=idMap.get(e.id)!;value.x=offsetX+(e.x-x)*scale;value.y=offsetY+(e.y-y)*scale;
    value.width=e.width*scale;value.height=e.height*scale;value.frameId=p.frameId||null;
    if(p.opacity!==undefined)value.opacity=Number(e.opacity??100)*p.opacity/100;
    value.groupIds=[...e.groupIds.map(g=>{if(!groups.has(g))groups.set(g,`${p.id}__group_${groups.size}`);return groups.get(g)!;}),...groupIds];
    value.customData={...e.customData,autoFlowLibrary:{instanceId:p.id,libraryItemId:p.libraryItemId}};
    if(e.type==="text")value.fontSize=e.fontSize*scale;
    if("points" in e)value.points=e.points.map(([a,b])=>[a*scale,b*scale]);
    if("containerId" in e)value.containerId=e.containerId?idMap.get(e.containerId)||null:null;
    // Legacy SDK fallback rehydrates boundElementIds on every reopen.
    // Only references within this instance may survive cloning.
    const legacy = Array.isArray(value.boundElementIds) ? value.boundElementIds : [];
    delete value.boundElementIds;
    value.boundElements=(e.boundElements ?? legacy.map(id => ({id, type: 'arrow'})))?.map(b=>({...b,id:idMap.get(b.id)!})).filter(b=>b.id)||null;
    for(const key of ["startBinding","endBinding"] as const) {
      if(!(key in e))continue;
      const binding=value[key] as {elementId:string;gap?:number}|null|undefined;
      value[key]=binding&&idMap.has(binding.elementId)?{...binding,elementId:idMap.get(binding.elementId)!,
        ...(typeof binding.gap==="number"?{gap:binding.gap*scale}:{})}:null;
    }
    return value;
  });
  // Native transparent rectangle supplies a stable endpoint for this compound icon.
  const anchor:SceneElement={id:p.id,type:"rectangle",x:p.x,y:p.y,width:p.width,height:p.height,
    strokeColor:"transparent",backgroundColor:"transparent",opacity:p.opacity??100,groupIds,
    customData:{autoFlowLibrary:{instanceId:p.id,libraryItemId:p.libraryItemId}},frameId:p.frameId||null};
  return harmonizeLibraryParts([anchor,...parts], elements as unknown as Record<string, unknown>[], p.libraryItemId || '', p);
}
export async function instantiateLibrary(p:LibraryPlacement, options?:{businessCaption?:boolean; captionText?:string; iconSlot?:number}):Promise<SceneElement[]> {
  const id=p.libraryItemId||"";
  const source=await workspace.libraryItems.get(id)||await archivedBuiltin(id);
  if(!source||!Array.isArray(source.elements)||!source.elements.length)throw new Error("素材不存在或已删除");
  const {restoreElements,getCommonBounds}=await import("@excalidraw/excalidraw");
  const original=prepareBuiltinItem(source).elements as Record<string, unknown>[];
  const aliases=(source as {aliases?:unknown}).aliases;
  const names=[catalogItems.get(source.id)?.name,source.name,...(Array.isArray(aliases)?aliases:[]),
    ...(materialPolicy(source.id)?.captionNames||[])].filter((name):name is string=>typeof name==='string');
  const replacement = options?.captionText?.trim().toLowerCase();
  const repeatedName = replacement && names.some(name => name.toLowerCase().trim() === replacement);
  const prepared=options?.businessCaption && (repeatedName || !builtinDefinition(id)?.preserveWordmark)
    ? withoutCatalogCaptions(original,names) : original;
  // Small, hatched swatches create moiré at diagram scale. Keep the pack's
  // hue on the outline and use a translucent wash on cloned icon backplates.
  const badge = prepared.some(part=>part.type==='ellipse' && ['hachure','cross-hatch'].includes(String(part.fillStyle)) &&
    /^#(?:[0-4][0-9a-f]){3}$/i.test(String(part.backgroundColor)));
  const art = prepared.map(part => {
    if (!catalogItems.has(id) || Number(p.width) > 112) return part;
    // High-frequency hatching on a dark badge obscures its white glyph.
    // Preserve color and use a clean silhouette for small built-in marks.
    if (badge && part.type==='line' && /^#(?:fff|ffff|ffffff|ffffffff)$/i.test(String(part.backgroundColor))) {
      return {...part,roughness:0,strokeWidth:0.6};
    }
    if (badge && part.type === 'ellipse' && /^#(?:[0-4][0-9a-f]){3}$/i.test(String(part.backgroundColor))) {
      return {...part,fillStyle:'solid',roughness:0};
    }
    if (part.type !== 'rectangle' || part.fillStyle !== 'cross-hatch' || !/^#[a-f0-9]{6}([a-f0-9]{2})?$/i.test(String(part.backgroundColor))) return part;
    const hue = String(part.backgroundColor).slice(0, 7);
    return { ...part, fillStyle: 'solid', backgroundColor: hue + '20', strokeColor: hue, strokeWidth: 1 };
  });
  const elements=libraryInstanceSource(art) as unknown as ExcalidrawElement[];
  const bounds=measuredLibraryBounds(elements,getCommonBounds);
  // A square slot is measured from the parent card. Equal height alone
  // overweights wide, solid logos and shrinks thin outline marks.
  const slot = options?.iconSlot;
  const normalize = slot && catalogItems.has(id) && !p.strokeWidth && p.width && p.height;
  const originalSlot = p;
  if (normalize && slot) {
    const filled = art.some(e=>e.backgroundColor && !['transparent','#fff','#ffffff','none'].includes(String(e.backgroundColor).toLowerCase())
      && Number(e.width)*Number(e.height) > (bounds[2]-bounds[0])*(bounds[3]-bounds[1])*.14);
    const ratio = (bounds[2]-bounds[0])/(bounds[3]-bounds[1]);
    const side = Math.min(Math.max(p.width!,p.height!),slot * (filled && ratio > .85 ? .86 : 1));
    p = {...p, x:p.x+(p.width!-side)/2, y:p.y+(p.height!-side)/2, width:side, height:side};
  }
  const parts = expandLibraryElements(p,elements,bounds);
  if (normalize && slot) {
    // Keep the authored anchor height so rows and caption baselines
    // do not shift when dense artwork is optically inset.
    const width = Math.max(originalSlot.width!,p.width!);
    const height = Math.max(originalSlot.height!,p.height!);
    Object.assign(parts[0],{width,height,x:p.x+(p.width!-width)/2,y:p.y+(p.height!-height)/2});
    for (const part of parts.slice(1)) {
      if (part.type !== 'text' && Number(part.strokeWidth) > slot/32) part.strokeWidth = slot/32;
    }
  }
  return restoreElements(parts as unknown as ExcalidrawElement[],null) as unknown as SceneElement[];
}
export function libraryInstanceId(element:SceneElement):string|undefined {
  const data=element.customData as {autoFlowLibrary?:{instanceId?:string}}|undefined;
  return data?.autoFlowLibrary?.instanceId;
}
