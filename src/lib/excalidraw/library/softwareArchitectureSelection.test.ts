import {expect,it} from 'vitest';
import {libraryCatalog,catalogItems} from './catalog';
import {activeBuiltin} from './builtinSelection';
import {selectLibraryCandidates} from './candidates';

it('keeps the six requested architecture depictions under their semantic names',()=>{
 const items=libraryCatalog.items.filter(item=>item.packId==='software-architecture'&&activeBuiltin(item.id));
 expect(items.map(item=>catalogItems.get(item.id)?.name)).toEqual(['Microservice','Database','Cache','Documents','Web browser','Mobile device']);
 const geometry=[{id:'art',type:'rectangle',x:0,y:0,width:60,height:60}];
 const candidates=selectLibraryCandidates(items.map(item=>({id:item.id,name:item.name,elements:geometry})),{},'微服务、数据库、缓存、文档、浏览器和移动设备');
 expect(candidates.filter(item=>item.libraryItemId.startsWith('lib-software-architecture-'))).toHaveLength(6);
});

it('keeps a matching authored alternative when its English name is shared with another drawing',()=>{
 const ids=selectLibraryCandidates(libraryCatalog.items.map(item=>({...item,elements:[{id:'art',type:'rectangle',x:0,y:0,width:60,height:60}]})),{},'文档写入向量数据库，使用缓存 Cache')
  .map(item=>item.libraryItemId);
 expect(ids).toEqual(expect.arrayContaining(['lib-software-architecture-1','lib-system-design-6']));
});

it('does not resurrect the removed pipeline through cache, favourites or explicit requests',()=>{
 const id='lib-software-architecture-3';
 const item={id,name:'Message pipeline',elements:[{id:'art',type:'rectangle',x:0,y:0,width:60,height:60}]};
 expect(selectLibraryCandidates([item],{[id]:{name:'管道',aliases:['消息队列'],preferred:true,updatedAt:1}},'使用素材库里的管道和消息队列',[id],{includeArchived:true,includeGeneric:true})).toEqual([]);
});
