import manifest from "../../../../public/libraries/catalog.json";
import {activeBuiltin,builtinDefinition} from './builtinSelection';
export const libraryCatalog=manifest;
export const catalogItems=new Map(manifest.items.map(item=>[item.id,{...item,name:builtinDefinition(item.id)?.name||item.name}]));
export function libraryInstanceId(element:Record<string,unknown>):string|undefined {
  const data=element.customData as {autoFlowLibrary?:{instanceId?:string}}|undefined;
  return data?.autoFlowLibrary?.instanceId;
}
export function libraryDesignCatalog(ids?:string[]) {
  const enabled=ids?new Set(ids):undefined;
  return [...catalogItems.values()].filter(item=>enabled?enabled.has(item.id):activeBuiltin(item.id))
    .map(item=>{
      const definition=builtinDefinition(item.id);
      return {libraryItemId:item.id,name:item.name,width:item.width,height:item.height,
        ...(definition?.aliases?.length?{aliases:definition.aliases}:{}),
        ...(definition?.appearance?{appearance:definition.appearance}:{})};
    });
}
