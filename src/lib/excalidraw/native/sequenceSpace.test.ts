import { expect, it } from 'vitest';
import { coordinateSequenceSpace, restoreMessageRows } from './sequenceSpace';
import type { SceneElement } from './design';
const scene: SceneElement[] = [
  ...[100, 300].map(x => ({ id: `header${x}`, type: 'rectangle', x: x - 50, y: 0, width: 100, height: 40 })),
  ...[100, 300].map(x => ({ id: `life${x}`, type: 'line', x, y: 40, height: 160, strokeStyle: 'dashed', points: [[0, 0], [0, 160]] })),
  { id: 'message', type: 'arrow', x: 100, y: 250, points: [[0, 0], [200, 0]] },
  { id: 'fragment', type: 'rectangle', x: 70, y: 150, width: 260, height: 160, strokeStyle: 'dashed', backgroundColor: '#eee' },
];
it('puts branch backgrounds behind messages and extends life without moving message rows', () => {
  const result = coordinateSequenceSpace(scene, '下单时序图');
  expect(result.elements[0].id).toBe('fragment');
  expect(result.elements.find(element => element.id === 'life100')?.points).toEqual([[0, 0], [0, 242]]);
  expect(result.elements.find(element => element.id === 'message')).toMatchObject(scene[4]);
  expect(result.messageIds.has('message')).toBe(true);
  expect(scene[2].height).toBe(160);
});
it('does not rearrange general illustrations or infer a sequence from a title alone', () => {
  expect(coordinateSequenceSpace(scene, '系统架构').elements).toBe(scene);
  const missing = scene.filter(element => element.id !== 'header300');
  expect(coordinateSequenceSpace(missing, '时序图').elements).toBe(missing);
});

it('preserves repeated messages and self calls between bindable lifelines', () => {
  const rails = ['left','right'].map((id,i)=>({type:'rectangle',id,x:i*180,y:0,width:3,height:400,strokeStyle:'dashed'}));
  const arrows = ['right','right','left'].map((elementId,i)=>({type:'arrow',id:String(i),x:0,y:50+60*i,
    startBinding:{elementId:'left'},endBinding:{elementId}}));
  const solid = [...rails.map(e=>({...e,strokeStyle:'solid'})),...arrows];
  expect(coordinateSequenceSpace(solid,'sequence').messageIds.size).toBe(0);
  expect(coordinateSequenceSpace(solid,'sequence',true).messageIds.size).toBe(3);
  expect(coordinateSequenceSpace(solid,'network',true).messageIds.size).toBe(0);
  expect([...coordinateSequenceSpace([...rails,...arrows],'sequence').messageIds]).toEqual(['0','1','2']);
  expect(coordinateSequenceSpace([...rails,...arrows],'network').messageIds.size).toBe(0);
});

it('recovers authored time after SDK center binding without detaching captions',()=>{
  const rails = ['a','b'].map((id,i)=>({type:'rectangle',id,x:i*200,y:0,width:2,height:500}));
  const result = restoreMessageRows([...rails,{id:'msg',type:'arrow',x:0,y:250},
    {id:'caption',type:'text',width:60,height:16,containerId:'msg'}],new Set(['msg']),
    [{type:'arrow',id:'msg',x:1,y:120,points:[[0,0],[200,0]],start:{id:'a'},end:{id:'b'}}]);
  expect(result[2]).toMatchObject({y:120,startBinding:{elementId:'a'},endBinding:{elementId:'b'}});
  expect(result[3]).toMatchObject({y:112,containerId:'msg'});
});
