import {expect,it} from 'vitest';
import {nativeMotionMembers,storeNativeMotion} from './native';
const pulse=[{type:'scale',from:1,to:1.1,duration:1600}];
const animated=(id:string,groupIds:string[],members?:string[])=>({id,type:'rectangle',groupIds,
  customData:{vexMotion:pulse,...members===undefined?{}:{vexMotionMembers:members}}});

it('does not capture independently animated peers through a common outer group',()=>{
  const a=animated('a',['a-art','scene']),b=animated('b',['b-art','scene']);
  const elements=[a,{id:'a-face',type:'ellipse',groupIds:['a-art','scene']},b,
    {id:'b-face',type:'ellipse',groupIds:['b-art','scene']},{id:'title',type:'text',groupIds:['scene']}];
  expect(nativeMotionMembers('a',elements)).toEqual(new Set(['a','a-face']));
  expect(nativeMotionMembers('b',elements)).toEqual(new Set(['b','b-face']));
});

it('keeps distinct targets independent even when they share their only editor group',()=>{
  const elements=[animated('a',['scene']),animated('b',['scene']),{id:'caption',type:'text',containerId:'a',groupIds:['scene']}];
  expect(nativeMotionMembers('a',elements)).toEqual(new Set(['a','caption']));
  expect(nativeMotionMembers('b',elements)).toEqual(new Set(['b']));
});

it('respects explicit children without pulling in editor-group siblings',()=>{
  const elements=[animated('server',['scene'],['lamp']),{id:'lamp',type:'ellipse',groupIds:['scene']},
    {id:'packet',type:'ellipse',groupIds:['scene']},{id:'deleted',type:'rectangle',isDeleted:true}];
  expect(nativeMotionMembers('server',elements)).toEqual(new Set(['server','lamp']));
  expect(nativeMotionMembers('deleted',elements)).toEqual(new Set());
});

it('uses library-instance ownership and includes bound labels, not unrelated outer groups',()=>{
  const elements=[{...animated('body',['scene']),customData:{vexMotion:pulse,autoFlowLibrary:{instanceId:'actor'}}},
    {id:'face',type:'ellipse',customData:{autoFlowLibrary:{instanceId:'actor'}}},
    {id:'name',type:'text',containerId:'body'},{id:'other',type:'rectangle',groupIds:['scene']}];
  expect(nativeMotionMembers('body',elements)).toEqual(new Set(['body','face','name']));
});

it('does not expand a particle emitter into its surrounding diagram group or bound caption',()=>{
  const elements=[{id:'edge',type:'arrow',groupIds:['scene'],customData:{vexMotion:[{type:'path',pathId:'edge',duration:1200}]}},
    {id:'name',type:'text',containerId:'edge'},{id:'server',type:'rectangle',groupIds:['scene']}];
  expect(nativeMotionMembers('edge',elements)).toEqual(new Set(['edge']));
});

it('stores the entire authored child hierarchy and terminates cyclic references',()=>{
  const changes=[{id:'root',type:'rectangle',children:['middle'],motion:pulse},
    {id:'middle',type:'rectangle',children:['inner']},{id:'inner',type:'rectangle',children:['leaf']},
    {id:'leaf',type:'ellipse',children:['middle']}];
  const output=storeNativeMotion([{id:'root',type:'rectangle'}],changes,new Map());
  expect(nativeMotionMembers('root',[...output,...changes.slice(1)])).toEqual(new Set(['root','middle','inner','leaf']));
});

it('includes static nested artwork while leaving the outer scene outside the moving group',()=>{
  const elements=[animated('body',['robot','scene']),{id:'eye',type:'ellipse',groupIds:['face','robot','scene']},
    {id:'neighbour',type:'rectangle',groupIds:['scene']}];
  expect(nativeMotionMembers('body',elements)).toEqual(new Set(['body','eye']));
});

it('inherits persisted child ownership when a parent animation is added after reopening',()=>{
  const source=[{id:'root',type:'rectangle'},animated('child',[],['leaf']),{id:'leaf',type:'ellipse'}];
  const output=storeNativeMotion(source,[{id:'root',type:'rectangle',children:['child'],motion:pulse}],new Map(source.map(e=>[e.id,e])));
  expect(nativeMotionMembers('root',output)).toEqual(new Set(['root','child','leaf']));
  const old=[animated('root',[],['child']),animated('child',[],['leaf']),{id:'leaf',type:'ellipse'}];
  expect(nativeMotionMembers('root',old)).toEqual(new Set(['root','child','leaf']));
});
