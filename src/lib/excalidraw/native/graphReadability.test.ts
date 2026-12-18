import { expect, it } from 'vitest';
import { reserveCaptionSpace } from './draftSpacing';
import { sceneQuality } from './quality';
import { sceneObstacles } from './pathObstacles';
import { clearSequenceGuides } from './sequenceSpace';
import type { NativeSkeleton } from './protocol';

it('reserves a measured caption gap without splitting a fan-out column', () => {
  const root = {type:'rectangle', x:0, y:80, width:100,height:60,id:'a'} as const;
  const kids = ['b','c','d'].map((id,i)=>({...root,id,x:150,y:i*80}));
  const input:NativeSkeleton[] = [root,...kids,...kids.map(({id})=>({
    id:'to-'+id,type:'arrow', x:0,y:0,label:{text:'ABC'},
    connection:{start:{id:'a'},end:{id}},
  } as const))];
  const spaced = reserveCaptionSpace(input,()=>160);
  expect(spaced.slice(1,4).map(e=>e.x)).toEqual([296,296,296]);
  expect(input[1].x).toBe(150);
  expect(reserveCaptionSpace([...input,{type:'line',id:'manual',x:0,y:0}],()=>160)[1].x).toBe(150);
});

it('counts a caption hitting a solid node even with no other text', () => {
  const node = {id:'a',type:'rectangle',x:0,y:0,width:100,height:50};
  const label = {id:'t',type:'text',containerId:'e',x:91,y:10,width:40,height:20,text:'width'};
  const edge = {id:'e',type:'arrow',x:101,y:25,points:[[0,0],[40,0]]};
  expect(sceneQuality([node,label,edge]).captionOverlaps).toEqual([['t','a']]);
});

it('allows routes through a titled enclosure with one independent subject', () => {
  const outer = {id:'o',type:'rectangle',x:0,y:0,width:300,height:200,boundElements:[{id:'t',type:'text'}]};
  const heading = {id:'t',type:'text',containerId:'o',x:10,y:10,width:100,height:20,text:'region',verticalAlign:'top'};
  const child = {id:'a',type:'rectangle',x:48,y:60,width:80,height:30};
  const edge = {id:'e',type:'arrow',startBinding:{elementId:'a'}};
  expect(sceneObstacles([outer,heading,child,edge]).map(e=>e.id)).toEqual(['t','a']);
  expect(sceneObstacles([outer,heading,child,{...edge,endBinding:{elementId:'o'}}]).map(e=>e.id)).toContain('o');
});

it('leaves message arrows intact and keeps interrupted lifelines grouped', () => {
  const guide={id:'l',type:'line',strokeStyle:'dashed',x:10,y:0,points:[[0,0],[0,180]]};
  const text={id:'t',type:'text',x:5,y:50,width:50,height:20};
  const edge={...guide,id:'m',type:'arrow'};
  const result=clearSequenceGuides([guide,text,edge]);
  expect(result).toHaveLength(4);
  expect(result[0].groupIds).toEqual(result[1].groupIds);
  expect(result[0].height).toBe(47);
  expect(result[1].y).toBe(73);
  expect(result.at(-1)).toBe(edge);
});
