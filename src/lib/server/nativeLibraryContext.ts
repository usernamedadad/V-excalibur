import type { DesignLibraryItem } from "@/lib/excalidraw/library/metadata";
import {metadataTerms} from '@/lib/excalidraw/library/metadata';
import {matchesLibraryTerm} from '@/lib/excalidraw/library/matchTerm';
import {materialScopeText} from '@/lib/excalidraw/library/materialScopeText';
import {productCandidateInScope} from '@/lib/excalidraw/library/productScope';
import {nativeAssetFitsIntent, nativeRoleHints} from './nativeRoleLibrary';

/** Small initial hints; discovery tools retain access to the enabled pool. */
export function nativeSceneLibraryContext(items:DesignLibraryItem[],prompt:string,retainedIds:string[]){
  const scope=materialScopeText(prompt),retained=new Set(retainedIds),roleHints=nativeRoleHints(scope);
  return nativeLibraryContext(items.filter(item=>retained.has(item.libraryItemId)
    ||nativeAssetFitsIntent(item.libraryItemId,scope) && (roleHints.has(item.libraryItemId)
      || productCandidateInScope(item,scope)===true
      || metadataTerms({name:item.name,aliases:item.aliases||[]}).some(term=>matchesLibraryTerm(scope,term)))));
}

/** Lossless LLM representation of already validated candidates; HTTP input stays an array. */
export function nativeLibraryContext(items: DesignLibraryItem[]) {
  if (!items.length) return items;
  const columns: (keyof DesignLibraryItem)[] = ["libraryItemId", "name", "width", "height"];
  if (items.some(item => Object.hasOwn(item, "aliases"))) columns.push("aliases");
  if (items.some(item => Object.hasOwn(item, "appearance"))) columns.push("appearance");
  if (items.some(item => Object.hasOwn(item, "visualStyle"))) columns.push("visualStyle");
  return { columns, rows: items.map(item => columns.map(key => item[key] ?? null)) };
}
