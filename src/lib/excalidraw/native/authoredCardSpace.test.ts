import { expect, it } from 'vitest';
import { reserveAuthoredCardSpace } from './authoredCardSpace';
import type { NativeSkeleton } from './protocol';
import type { SceneElement } from './design';
const bounds = (e: SceneElement) => [Number(e.x), Number(e.y), Number(e.x) + Number(e.width), Number(e.y) + Number(e.height)];
const card = (id: string, x: number, y: number): NativeSkeleton => ({id,type:'rectangle',x,y,width:160,height:90,
  children:[id+'-title'],contentSlots:{layout:'text',title:id+'-title',artwork:[]}});
const declarations = (): NativeSkeleton[] => [{id:'scope',type:'rectangle',x:0,y:0,width:500,height:500,children:['a','b']},
  card('a',40,40),card('b',240,40),{id:'b-title',type:'text',x:260,y:60,text:'原始标题',fontSize:16}];

it('keeps an authored horizontal separation, full stock ownership and unrelated content', () => {
  const d=declarations(), scene=d.map(e=>({...e})) as SceneElement[];
  scene[1].width=300;
  scene.push({id:'stock',type:'rectangle',x:260,y:80,width:50,height:40,strokeColor:'#f38020',angle:.1,
    customData:{autoFlowLibrary:{instanceId:'b'}}},
  {id:'stock-arrow',type:'arrow',x:280,y:80,points:[[0,0],[20,20]],customData:{autoFlowLibrary:{instanceId:'b'}}},
  {id:'note',type:'text',x:600,y:20,text:'独立说明'},
  {id:'edge',type:'arrow',x:0,y:0,points:[[0,0],[10,10]],startBinding:{elementId:'a'},endBinding:{elementId:'b'}});
  const after=reserveAuthoredCardSpace(scene,d,bounds), get=(id:string)=>after.find(e=>e.id===id)!;
  expect(get('b').x).toBe(380);expect(get('b').y).toBe(40);
  expect(get('b-title').x).toBe(400);
  expect(get('stock')).toMatchObject({x:400,strokeColor:'#f38020',angle:.1});
  expect(get('stock-arrow')).toMatchObject({x:420,y:80,points:[[0,0],[20,20]]});
  expect(get('note')).toBe(scene.at(-2));expect(get('edge')).toBe(scene.at(-1));
  expect(reserveAuthoredCardSpace(after,d,bounds)).toEqual(after);
});

it('keeps ambiguous shared descendants in their authored positions', () => {
  const d=declarations();d[0].children!.push('c');
  d.push({...card('c',240,200),children:['b-title']});
  const scene=d.map(e=>({...e})) as SceneElement[];scene[1].width=300;
  expect(reserveAuthoredCardSpace(scene,d,bounds)).toBe(scene);
});

it('does not move a card through an unrelated note or leave an unowned caption behind', () => {
  const d=declarations(), scene=d.map(e=>({...e})) as SceneElement[];scene[1].width=300;
  scene.push({id:'note',type:'text',x:440,y:50,width:70,height:30,text:'独立说明'});
  expect(reserveAuthoredCardSpace(scene,d,bounds)).toBe(scene);
  scene[scene.length-1]={id:'caption',type:'text',x:270,y:90,width:70,height:30,text:'未声明归属'};
  expect(reserveAuthoredCardSpace(scene,d,bounds)).toBe(scene);
});

it('moves explicitly grouped artwork with its own card rather than detaching it', () => {
  const d=declarations();d[2].groupIds=['b-art'];
  d.push({id:'art',type:'ellipse',x:260,y:80,width:30,height:30,groupIds:['b-art']});
  const scene=d.map(e=>({...e})) as SceneElement[];scene[1].width=300;
  const result=reserveAuthoredCardSpace(scene,d,bounds);
  expect(result.find(e=>e.id==='b')?.x).toBe(380);expect(result.find(e=>e.id==='art')?.x).toBe(400);
});

it('checks moved grouped captions outside the card frame against stationary content', () => {
  const d=declarations();d[2].groupIds=['b-art'];
  d.push({id:'caption',type:'text',x:250,y:145,width:90,height:20,text:'外置说明',groupIds:['b-art']},
    {id:'note',type:'text',x:420,y:145,width:75,height:20,text:'独立说明'});
  const scene=d.map(e=>({...e})) as SceneElement[];scene[1].width=300;
  expect(reserveAuthoredCardSpace(scene,d,bounds)).toBe(scene);
});

it('preserves authored overlaps and leaves explicit rows to their declared layout', () => {
  const d=declarations();d[2].x=80;
  const scene=d.map(e=>({...e})) as SceneElement[];scene[1].height=400;
  expect(reserveAuthoredCardSpace(scene,d,bounds)).toBe(scene);
  d[0].contentRows=[['a','b']];d[2].x=240;
  expect(reserveAuthoredCardSpace(scene,d,bounds)).toBe(scene);
});
