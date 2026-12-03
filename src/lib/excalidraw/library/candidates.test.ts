import {expect,it} from 'vitest';
import {selectLibraryCandidates} from './candidates';
const geometry=[{id:'shape',type:'rectangle',x:0,y:0,width:80,height:80}];
const items=['User','Server','Document','Database','Docker'].map((name,index)=>({id:`fixture-${index}`,name,elements:geometry}));
it.each(['画一个消息交互图','画一个知识处理系统图','画一个订单架构图','画一个产品规划图'])(
  'keeps the concept vocabulary visible when the request is abstract: %s',prompt=>{
    const result=selectLibraryCandidates(items,{},prompt);
    expect(result.map(item=>item.name).sort()).toEqual(items.map(item=>item.name).sort());
  });
it('ranks an explicit subject without excluding useful supporting concepts',()=>{
  const result=selectLibraryCandidates(items,{},'画一个 Docker 环境');
  expect(result[0].name).toBe('Docker');expect(result.some(item=>item.name==='Server')).toBe(true);
});
it('keeps a preferred personal version when its concept is implicit in the request',()=>{
  const personal={id:'personal-user',name:'我的人物',elements:geometry};
  const result=selectLibraryCandidates([...items,personal],{'personal-user':{name:'我的人物',aliases:['User'],preferred:true,updatedAt:1}},'画一个订单架构');
  expect(result.some(item=>item.libraryItemId==='personal-user')).toBe(true);
  expect(result.some(item=>item.name==='User')).toBe(false);
});
