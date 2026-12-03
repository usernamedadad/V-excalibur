import { expect, it } from 'vitest';
import { withoutCatalogCaptions } from './catalogCaptions';
import { readFileSync } from 'node:fs';
import catalog from '../../../../public/libraries/catalog.json';
import { materialPolicy } from './curation';
const art={id:'art',type:'ellipse',x:10,y:10,width:40,height:60,strokeColor:'#111',backgroundColor:'transparent'};
const caption={id:'caption',type:'text',text:'Users',x:5,y:80,width:50,height:20};
it('removes external catalogue names for any supplied name or alias without mutating a pack',()=>{
 const source=[art,caption],copy=structuredClone(source);
 expect(withoutCatalogCaptions(source,['People','Users']).map(e=>e.id)).toEqual(['art']);
 expect(source).toEqual(copy);
 expect(withoutCatalogCaptions([{...caption,text:'员工',id:'only-text'}],['员工'])).toHaveLength(1);
});
it('retains embedded, bound and unrelated business labels',()=>{
 const inside={...caption,id:'inside',x:15,y:25,width:20,height:15};
 const bound={...caption,id:'bound',containerId:'art'};
 const business={...caption,id:'business',text:'财务员工'};
 expect(withoutCatalogCaptions([art,inside,bound,business],['Users'])).toHaveLength(4);
});
it('does not let invisible alignment padding turn an external caption into artwork',()=>{
 const padding={...art,id:'padding',x:0,y:0,width:200,height:200,opacity:0};
 expect(withoutCatalogCaptions([padding,art,caption],['users']).map(e=>e.id)).toEqual(['padding','art']);
});
it.each(['lib-architecture-6','lib-architecture-7','lib-architecture-9','lib-it-18','lib-it-20'])('separates captions in the actual %s pack item',id=>{
 const item=catalog.items.find(item=>item.id===id)!;
 const pack=catalog.packs.find(pack=>pack.id===item.packId)!;
 const source=JSON.parse(readFileSync(`public${pack.url}`,'utf8')).libraryItems[item.itemIndex].elements as Record<string,unknown>[];
 const original=structuredClone(source),result=withoutCatalogCaptions(source,[item.name]);
 expect(source.some(part=>part.type==='text'&&part.text===item.name)).toBe(true);
 expect(result.some(part=>part.type==='text'&&part.text===item.name)).toBe(false);
 expect(result.filter(part=>part.type!=='text')).toEqual(source.filter(part=>part.type!=='text'));
 expect(source).toEqual(original);
});
it.each(['lib-architecture-8','lib-it-22'])('recognizes the original caption of renamed %s artwork without broadening retrieval aliases',id=>{
 const item=catalog.items.find(item=>item.id===id)!;
 const pack=catalog.packs.find(pack=>pack.id===item.packId)!;
 const source=JSON.parse(readFileSync(`public${pack.url}`,'utf8')).libraryItems[item.itemIndex].elements as Record<string,unknown>[];
 const original=structuredClone(source),policy=materialPolicy(id)!;
 expect(source.some(part=>part.type==='text'&&part.text==='Device')).toBe(true);
 const result=withoutCatalogCaptions(source,[item.name,...policy.captionNames||[]]);
 expect(result.some(part=>part.type==='text'&&part.text==='Device')).toBe(false);
 expect(result.filter(part=>part.type!=='text')).toEqual(source.filter(part=>part.type!=='text'));
 expect(source).toEqual(original);
 expect(policy.aliases).not.toContain('Device');
});
