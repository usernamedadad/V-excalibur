import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { workspace } from "../../local/database";
import type { SceneElement } from "../native/design";
import { measuredLibraryBounds, type LibraryBounds } from "./measuredBounds";
import { harmonizeLibraryParts, type MaterialStyle } from './harmonize';
import { libraryInstanceSource } from './visibleArtwork';
import { withoutCatalogCaptions } from './catalogCaptions';
import { catalogItems } from './catalog';
import { materialPolicy } from './curation';
import {prepareBuiltinItem} from './builtinSelection';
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
    value.boundElements=e.boundElements?.map(b=>({...b,id:idMap.get(b.id)!})).filter(b=>b.id)||null;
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
export async function instantiateLibrary(p:LibraryPlacement, options?:{businessCaption?:boolean}):Promise<SceneElement[]> {
  const id=p.libraryItemId||"";
  const source=await workspace.libraryItems.get(id)||await archivedBuiltin(id);
  if(!source||!Array.isArray(source.elements)||!source.elements.length)throw new Error("素材不存在或已删除");
  const {restoreElements,getCommonBounds}=await import("@excalidraw/excalidraw");
  const original=prepareBuiltinItem(source).elements as Record<string, unknown>[];
  const aliases=(source as {aliases?:unknown}).aliases;
  const names=[catalogItems.get(source.id)?.name,source.name,...(Array.isArray(aliases)?aliases:[]),
    ...(materialPolicy(source.id)?.captionNames||[])].filter((name):name is string=>typeof name==='string');
  const prepared=options?.businessCaption&&!catalogItems.has(source.id) ? withoutCatalogCaptions(original,names) : original;
  const elements=libraryInstanceSource(prepared) as unknown as ExcalidrawElement[];
  const bounds=measuredLibraryBounds(elements,getCommonBounds);
  return restoreElements(expandLibraryElements(p,elements,bounds) as unknown as ExcalidrawElement[],null) as unknown as SceneElement[];
}
export function libraryInstanceId(element:SceneElement):string|undefined {
  const data=element.customData as {autoFlowLibrary?:{instanceId?:string}}|undefined;
  return data?.autoFlowLibrary?.instanceId;
}
