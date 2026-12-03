import {expect,it} from 'vitest';
import {usedLibraryItems} from './activity';
const pool=[{libraryItemId:'doc',name:'文档数据库',width:60,height:60}];
const item=(id:string,instanceId:string)=>({id,type:'rectangle',customData:{autoFlowLibrary:{instanceId,libraryItemId:'doc'}}});
it('counts only newly emitted committed instances, not search hits, retained art or removed instances',()=>{
 const records=[{type:'upsert',elements:[{id:'new',type:'library',libraryItemId:'doc'},{id:'removed',type:'library',libraryItemId:'doc'}]}];
 expect(usedLibraryItems([], [item('old','old')], pool)).toEqual([]);
 expect(usedLibraryItems(records,[item('old','old'),item('part1','new'),item('part2','new')],pool)).toEqual([{id:'doc',name:'文档数据库'}]);
 expect(usedLibraryItems(records,[item('old','old'),{...item('removed','removed'),isDeleted:true}],pool)).toEqual([]);
 expect(usedLibraryItems(records,[{...item('new','new'),opacity:0},{...item('part','new'),opacity:0}],pool)).toEqual([]);
});
