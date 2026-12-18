import type {DesignLibraryItem} from '@/lib/excalidraw/library/metadata';
import {materialScopeText} from '@/lib/excalidraw/library/materialScopeText';
import {materialEcosystem,materialEcosystems,mentionsProduct,requestedMaterialEcosystems,type MaterialEcosystem} from '@/lib/excalidraw/library/productScope';
import {browseCategories,browseCategory} from '@/lib/excalidraw/library/browseCategories';
import {nativeAssetFitsIntent} from './nativeRoleLibrary';

export const nativeLibraryGroups=['general',...browseCategories.filter(category=>category.id!=='all').map(category=>category.id)] as const;
export type NativeLibraryGroup=typeof nativeLibraryGroups[number];
export const nativeLibraryGroup=(item:DesignLibraryItem):NativeLibraryGroup=>materialEcosystem(item)||browseCategory(item.libraryItemId)||'general';
type LibraryIntent={text:string;excluded:MaterialEcosystem[]};

/** Current explicit platform wins. Otherwise preferences, attached structure
 * and the existing diagram are valid retrieval context, not new instructions. */
export function nativeLibraryIntent(request:string,context:string,retained:DesignLibraryItem[]=[]){
  const explicit=materialScopeText(request);
  const platforms=requestedMaterialEcosystems(explicit);
  const excluded=requestedMaterialEcosystems(request).filter(platform=>!platforms.includes(platform));
  return {text:platforms.length?explicit:`${context}\n${retained.map(item=>item.name).join(', ')}`,excluded};
}

/** One request-local registry for hints, reads, search and ID validation. Existing
 * instances survive edits even when the new request names a different platform. */
export function requestNativeLibrary(items:DesignLibraryItem[],prompt:string|LibraryIntent,retainedIds:readonly string[]=[]){
  const context=typeof prompt==='string'?nativeLibraryIntent(prompt,prompt):prompt;
  const intent=materialScopeText(context.text),platforms=requestedMaterialEcosystems(intent),retained=new Set(retainedIds);
  return items.filter(item=>{
    if(retained.has(item.libraryItemId))return true;
    if(!nativeAssetFitsIntent(item.libraryItemId,intent))return false;
    const group=nativeLibraryGroup(item);
    const platform=materialEcosystems.find(platform=>platform===group);
    if(platform&&context.excluded.includes(platform))return false;
    return !platform||platforms.includes(platform)||mentionsProduct(item,intent);
  });
}

export function nativeLibraryDirectory(items:DesignLibraryItem[]){
  return nativeLibraryGroups.flatMap(library=>{
    const count=items.filter(item=>nativeLibraryGroup(item)===library).length;
    const label=browseCategories.find(category=>category.id===library)?.label || '其他与个人素材';
    return count?[{library,label,count}]:[];
  });
}
