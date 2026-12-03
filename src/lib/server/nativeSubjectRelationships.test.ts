import {expect,it} from 'vitest';
import {coordinateSubjectRelationships} from './nativeSubjectRelationships';
import type {SubjectPlan} from './nativeSubjectPlan';
const subject=(name:string,kind:'capability'|'resource')=>({name,kind,depiction:name,queries:[]});
const plan:SubjectPlan={families:[{name:'业务服务',treatment:'illustrated',coordination:'一致读序',subjects:['A','B','C'].map(n=>subject(n,'capability'))},
 {name:'共享支撑',treatment:'objects',coordination:'共享资源',subjects:[subject('MQ','resource'),subject('Cache','resource')]}],composition:'按职责分区',
 relationships:[...['A','B','C'].map(from=>({from,to:'MQ',type:'发布',direction:'单向'})),{from:'A',to:'Cache',type:'读写'},{from:'A',to:'B',type:'调用'}]};
it('represents identical full-group dependencies with explicit member coverage and preserves their exact expansion',()=>{
 const result=coordinateSubjectRelationships(plan,'画架构图');
 expect(result).toHaveLength(3);expect(result[0].members).toEqual(['A','B','C']);
 const expanded=result.flatMap(({members,...r})=>members?members.map(from=>({...r,from})):[r]);
 expect(expanded).toEqual(plan.relationships);
 expect(result.slice(1)).toEqual(plan.relationships.slice(3));
});
it('retains partial, mixed-direction and duplicate dependencies rather than claim a whole-group scope',()=>{
 for(const relations of [plan.relationships.slice(1),plan.relationships.map((r,i)=>i===0?{...r,direction:'双向'}:r),[...plan.relationships,plan.relationships[0]]]){
  expect(coordinateSubjectRelationships({...plan,relationships:relations},'画架构图')).toEqual(relations);
 }
});
it('preserves formal or explicitly separate dependency views',()=>{
 for(const prompt of ['完整显示所有依赖关系','每个服务直接连接MQ','各服务分别连接支撑','画数据流图'])
  expect(coordinateSubjectRelationships(plan,prompt)).toEqual(plan.relationships);
});
