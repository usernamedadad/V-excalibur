import {expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
const pack=JSON.parse(readFileSync('public/libraries/system-symbols.excalidrawlib','utf8')) as {libraryItems:{elements:{type:string;x:number;y:number;width:number;height:number}[]}[]};
import {libraryCatalog,libraryDesignCatalog} from './catalog';
import {browseCategory} from './browseCategories';
import {builtinDefinition} from './builtinSelection';

it('offers licensed native symbols with exact semantic identities and bounded editable geometry',()=>{
 const source=libraryCatalog.packs.find(pack=>pack.id==='system-symbols')!;
 expect(source.source).toContain('lucide');
 for(const item of libraryDesignCatalog().filter(item=>item.libraryItemId.startsWith('lib-system-symbols-'))){
  expect(browseCategory(item.libraryItemId)).toBe(item.libraryItemId==='lib-system-symbols-10'?'oci':'architecture');
  expect(builtinDefinition(item.libraryItemId)?.appearance).toBeTruthy();
 }
 expect(pack.libraryItems).toHaveLength(11);
 for(const item of pack.libraryItems)for(const element of item.elements){
  expect(['line','rectangle','ellipse']).toContain(element.type);
  expect([element.x,element.y,element.width,element.height].every(Number.isFinite)).toBe(true);
 }
});
