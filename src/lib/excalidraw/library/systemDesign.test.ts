import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {libraryCatalog} from './catalog';
import {activeBuiltin} from './builtinSelection';
import {selectLibraryCandidates} from './candidates';

it('preserves source indices and keeps the twelve remaining System Design Components active',()=>{
 const items=libraryCatalog.items.filter(item=>item.packId==='system-design');
 expect(items.map(item=>item.name)).toEqual(['Web Application','Archive','Stack Storage','Load Balancer','Object Storage','Mobile','Cache','Message Queue','CDN','Cold Storage','Relational DB','Columnar DB','Graph DB']);
 const pack=JSON.parse(readFileSync('public/libraries/system-design.excalidrawlib','utf8'));
 expect(pack.libraryItems).toHaveLength(13);
 expect(items.filter(item=>activeBuiltin(item.id)).map(item=>item.itemIndex)).toEqual([0,1,2,3,4,6,7,8,9,10,11,12]);
 expect(pack.libraryItems.every((item:{elements:{type:string}[]})=>item.elements.every(element=>['rectangle','ellipse','diamond','line','arrow','text','freedraw'].includes(element.type)))).toBe(true);
});

it('retrieves the selected components by what they depict without a vendor requirement',()=>{
 const geometry=[{id:'art',type:'rectangle',x:0,y:0,width:60,height:60}];
 const items=libraryCatalog.items.map(item=>({id:item.id,name:item.name,elements:geometry}));
 const result=selectLibraryCandidates(items,{},'网页应用和移动端经过负载均衡访问缓存与消息队列，使用对象存储、冷存储、关系型数据库、列式数据库和图数据库');
 expect(result.map(item=>item.libraryItemId)).toEqual(expect.arrayContaining([0,3,4,6,7,9,10,11,12].map(index=>`lib-system-design-${index}`)));
 expect(result.map(item=>item.libraryItemId)).not.toContain('lib-system-design-5');
});
