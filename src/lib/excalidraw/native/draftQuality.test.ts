import { expect, it } from 'vitest';
import { alignGraphTitle } from './titleDecoration';
import { refineDraftCorridors } from './draftRoutePolicy';
import { separateDraftBranches } from './localRouting';
import { sceneQuality } from './quality';

it('uses linked stock objects even without a diagram keyword, but respects explicit route instructions', () => {
  expect(refineDraftCorridors('部署一套网店系统', true)).toBe(true);
  expect(refineDraftCorridors('部署一套网店系统，箭头从左侧绕过', true)).toBe(false);
  expect(refineDraftCorridors('订单时序图', true)).toBe(false);
});

const box = { type:'rectangle', id:'root', x:0, y:100, width:80, height:60 };
it('centers a disconnected heading without moving decorated or left aligned text', () => {
  const right = {...box,id:'right',x:620};
  const title = { type:'text', id:'heading', x:220, y:0, width:100, height:32, fontSize:28 };
  expect(alignGraphTitle([box,right,title], '')[2].x).toBe(300);
  expect(alignGraphTitle([box,right,title], '标题靠左')[2]).toBe(title);
  expect(alignGraphTitle([box,right,{...title, groupIds:['banner']}], '')[2].x).toBe(220);
});

it('separates a crowded fan-out while keeping both endpoint identities and the fixed route', () => {
  const edge = { type:'arrow', id:'top', x:81, y:130, points:[[0,0],[24,0],[24,-100],[218,-100]],
    startBinding:{elementId:'root'}, endBinding:{elementId:'one'} };
  const scene = [box,{...box,id:'one',x:300,y:0},{...box,id:'two',x:300,y:200},edge,
    {...edge,id:'bottom',points:[[0,0],[24,0],[24,100],[218,100]],endBinding:{elementId:'two'}}];
  const repaired = separateDraftBranches(scene, new Set(['bottom']));
  expect(sceneQuality(scene).metrics.conflictPairs).toBe(1);
  expect(sceneQuality(repaired).metrics.conflictPairs).toBe(0);
  expect(repaired[3]).toBe(edge);
  expect(repaired[4]).toMatchObject({startBinding:{elementId:'root'},endBinding:{elementId:'two'}});
});
