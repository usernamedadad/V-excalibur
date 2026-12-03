import {expect,it} from 'vitest';
import {placeRouteLabel} from './routeLabelPlacement';
import {sceneObstacles} from './pathObstacles';
import {refineDraftCorridors} from './draftRoutePolicy';
it('validates a moved label against the proposed path instead of the replaced path',()=>{
 const nodes=[{id:'a',type:'rectangle',x:0,y:0,width:200,height:80},{id:'b',type:'rectangle',x:0,y:220,width:200,height:80},
 {id:'left',type:'rectangle',x:20,y:82,width:50,height:136},{id:'right',type:'rectangle',x:130,y:82,width:50,height:136}];
 const old={id:'edge',type:'arrow',x:250,y:80,points:[[0,0],[0,140]]};
 const next={...old,x:100};
 const label={id:'label',type:'text',containerId:'edge',x:75,y:140,width:50,height:20,text:'调用'};
 expect(placeRouteLabel(next,label,sceneObstacles([...nodes,old,label]),[...nodes,old,label],{beside:true})).toBeUndefined();
});
it('preserves explicitly requested faces while allowing ordinary architecture draft refinement',()=>{
 for(const text of ['画微服务架构图，从左端口出线','画流程图，出线必须走右端口','flowchart: exit node from left and enter target from top'])
  expect(refineDraftCorridors(text)).toBe(false);
 expect(refineDraftCorridors('画一个电商微服务架构图，用户访问、API 网关、微服务和通信四层，以及各服务自己的数据库。')).toBe(true);
});
