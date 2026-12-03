import type {DesignLibraryItem} from './metadata';
/** Only committed instances explicitly emitted in this turn count as used. */
export function usedLibraryItems(records:readonly unknown[],elements:readonly Record<string,unknown>[],pool:readonly DesignLibraryItem[]){
 const instances=new Set(records.flatMap(record=>{
  const value=record as {type?:string;elements?:Array<{type?:string;id?:string}>};
  return value.type==='upsert'?(value.elements||[]).filter(e=>e.type==='library').map(e=>e.id):[];
 }));
 const names=new Map(pool.map(item=>[item.libraryItemId,item.name])),used=new Map<string,{id:string;name:string}>();
 for(const element of elements){
  const data=(element.customData as {autoFlowLibrary?:{libraryItemId:string;instanceId:string}}|undefined)?.autoFlowLibrary;
  if(!element.isDeleted&&element.opacity!==0&&data&&instances.has(data.instanceId)&&names.has(data.libraryItemId))
   used.set(data.libraryItemId,{id:data.libraryItemId,name:names.get(data.libraryItemId)!});
 }
 return [...used.values()];
}
