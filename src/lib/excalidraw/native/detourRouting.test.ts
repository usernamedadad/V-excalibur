import {expect,it} from 'vitest';
import {routeNativeArrows} from './localRouting';
import {length,pathPoints} from './pathGeometry';
import {refineDraftCorridors} from './draftRoutePolicy';
const scene=[{id:'a',type:'rectangle',x:300,y:300,width:100,height:60},
 {id:'b',type:'rectangle',x:100,y:300,width:100,height:60},
 {id:'return',type:'arrow',x:299,y:330,points:[[0,0],[-20,0],[-20,-300],[-140,-300],[-140,0],[-98,0]],
  startBinding:{elementId:'a',gap:1,focus:0},endBinding:{elementId:'b',gap:1,focus:0},endArrowhead:'arrow'}];
it('shortens a clear but excessive model corridor while retaining the original bindings and direction',()=>{
 const result=routeNativeArrows(scene,new Set(['return']),undefined,{shortenDetours:new Set(['return'])});
 const before=scene[2],after=result[2];
 expect(length(pathPoints(after)!)).toBeLessThan(length(pathPoints(before)!)/2);
 expect(after.startBinding).toEqual(before.startBinding);expect(after.endBinding).toEqual(before.endBinding);
 expect(after.endArrowhead).toBe('arrow');
 expect(routeNativeArrows(scene,new Set(['return']))).toEqual(scene);
});
it('permits draft flow corridors to be refined but retains user-specified paths and timed messages',()=>{
 expect(refineDraftCorridors('画请假审批流程图')).toBe(true);
 expect(refineDraftCorridors('画审批流程图，连线指定从左侧绕到上方')).toBe(false);
 expect(refineDraftCorridors('画登录时序图')).toBe(false);
});
