import type { LibraryItems } from "@excalidraw/excalidraw/types";
import { workspace } from "../../local/database";
import { libraryCatalog,catalogItems } from "./catalog";
import {activeBuiltin,builtinDefinition,prepareBuiltinItem,visibleBuiltin} from './builtinSelection';
import { removedBuiltinItem } from './removedBuiltins';
import {withLibraryOwnership} from './ownership';
const packs=new Map<string,Promise<LibraryItems>>();
export async function loadLibraryPack(id:string):Promise<LibraryItems> {
  const pack=libraryCatalog.packs.find(p=>p.id===id);
  if(!pack)throw new Error("Unknown library pack");
  if(!packs.has(id))packs.set(id,(async()=>{
    const response=await fetch(pack.url);if(!response.ok)throw new Error("素材加载失败");
    const source=await response.json();
    const {restoreLibraryItems}=await import("@excalidraw/excalidraw");
    const items=restoreLibraryItems(source.libraryItems,"published");
    return items.map((item,index)=>({...item,id:`lib-${id}-${index}`}));
  })().catch(error=>{packs.delete(id);throw error;}));
  return packs.get(id)!;
}
export async function seedBuiltinLibrary(loadPack:(id:string)=>Promise<LibraryItems>):Promise<LibraryItems> {
  const initialized=await workspace.settings.get("library-initialized");
  const savedVersion=await workspace.settings.get("library-seed-version");
  const version=typeof savedVersion?.value==="number"?savedVersion.value:initialized?1:0;
  const additions=libraryCatalog.packs.filter(pack=>pack.seedVersion>version);
  if(!additions.length)return await workspace.libraryItems.toArray() as unknown as LibraryItems;
  const loaded=await Promise.all(additions.map(async pack=>({pack,items:await loadPack(pack.id)})));
  await workspace.transaction("rw",workspace.libraryItems,workspace.settings,async()=>{
    const current=await workspace.settings.get("library-seed-version");
    const latest=typeof current?.value==="number"?current.value:(await workspace.settings.get("library-initialized"))?1:0;
    const ids=new Set((await workspace.libraryItems.toArray()).map(item=>item.id));
    const items=loaded.filter(({pack})=>pack.seedVersion>latest).flatMap(({pack,items})=>items
      .filter(item=>(builtinDefinition(item.id)?.introducedIn??pack.seedVersion)>latest)).filter(item=>!ids.has(item.id));
    await workspace.libraryItems.bulkAdd(items.map(withLibraryOwnership));
    await workspace.settings.put({id:"library-initialized",value:true});
    await workspace.settings.put({id:"library-seed-version",value:Math.max(latest,...libraryCatalog.packs.map(pack=>pack.seedVersion))});
  });
  return await workspace.libraryItems.toArray() as unknown as LibraryItems;
}
let initialLoad:Promise<LibraryItems>|undefined;
async function migrateLibraryOwnership() {
  await workspace.transaction('rw',workspace.libraryItems,workspace.settings,async()=>{
    if((await workspace.settings.get('library-ownership-version'))?.value===1)return;
    await workspace.libraryItems.where('id').anyOf([...catalogItems.keys()]).modify({status:'published'});
    await workspace.settings.put({id:'library-ownership-version',value:1});
  });
}
export function localLibrary(options?:{includeRetired?:boolean}):Promise<LibraryItems> {
  if(!initialLoad)initialLoad=seedBuiltinLibrary(loadLibraryPack).finally(()=>{initialLoad=undefined;});
  return initialLoad.then(async items=>{
    await migrateLibraryOwnership();
    const saved=(await workspace.settings.get('library-metadata'))?.value as Record<string,{preferred?:boolean}>|undefined;
    return items.filter(item=>!removedBuiltinItem(item.id)&&(options?.includeRetired||visibleBuiltin(item.id,!!saved?.[item.id]?.preferred))).map(item=>withLibraryOwnership(prepareBuiltinItem(item)));
  });
}
/** Archived built-in IDs remain resolvable for existing drawings, even after a
 * library UI save stopped including them. Personal/deleted custom art is not restored. */
export async function archivedBuiltin(id:string) {
  const item=catalogItems.get(id);
  if(!item||activeBuiltin(id))return;
  return (await loadLibraryPack(item.packId)).find(value=>value.id===id);
}
export async function enabledLibraryIds() {
  const items=await localLibrary();return items.map(item=>item.id).filter(id=>catalogItems.has(id));
}
