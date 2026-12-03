import { expect, it } from 'vitest';
import { nativeRepairContext, assertRepairResult } from './repairContext';
import type { SceneElement } from './design';
const scene:SceneElement[]=[{id:'marketing',type:'rectangle',x:0,y:0,width:160,height:50},
  {id:'a',type:'text',x:10,y:10,width:100,height:20,text:'Content strategy',containerId:'marketing'},
  {id:'launch',type:'rectangle',x:80,y:0,width:140,height:50},
  {id:'b',type:'text',x:85,y:10,width:100,height:20,text:'Launch',containerId:'launch'},
  {id:'unrelated',type:'rectangle',x:0,y:200,width:140,height:50}];
it('targets the actual affected cards rather than unrelated rows',()=>{
  const context=nativeRepairContext(scene,'优化这个遮挡',[]);
  expect(context.scope.sort()).toEqual(['a','b','launch','marketing']);
  expect(context.issues[0].elementIds).toEqual(['a','b']);
});
it('does not accept an unrelated move as a successful repair',()=>{
  const after=scene.map(element=>element.id==='unrelated'?{...element,y:250}:element);
  expect(()=>assertRepairResult(scene,after,nativeRepairContext(scene,'修复重叠',[]))).toThrow('尚未解决');
});
it('accepts the local repair and refuses hiding the issue by deleting a label',()=>{
  const context=nativeRepairContext(scene,'修复重叠',[]);
  expect(()=>assertRepairResult(scene,scene.map(element=>element.id==='b'?{...element,x:230}:element),context)).not.toThrow();
  expect(()=>assertRepairResult(scene,scene.filter(element=>element.id!=='b'),context)).toThrow('删除文字');
});
it('accepts measurable partial improvement without deleting text or introducing another collision',()=>{
  const before = [...scene, {id:'c',type:'text',x:90,y:10,width:100,height:20,text:'third'}];
  const after = before.map(element=>element.id==='c'?{...element,x:400}:element);
  expect(()=>assertRepairResult(before,after,nativeRepairContext(before,'修复重叠',[]))).not.toThrow();
});
it('allows a user-observed issue beyond detector coverage to be edited',()=>{
  expect(()=>nativeRepairContext([scene[4]],'优化遮挡',[])).not.toThrow();
});
