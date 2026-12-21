import { expect, it } from 'vitest';
import { NativeSceneDecoder } from '@/lib/excalidraw/native/sceneStream';
import { NativeDesign } from '@/lib/excalidraw/native/design';
import { framePatches } from './nativeFrameCompatibility';

const box = { id:'desk', type:'rectangle', x:50, y:50, width:200, height:100 };
const frame = { ...box, id:'room', type:'frame', x:0, y:0, width:500, height:400, name:'Room' };
function decode(elements: unknown[], fresh = true) {
  const design = new NativeDesign();
  const decoder = new NativeSceneDecoder(true, new Set(), fresh);
  const records = decoder.feed(JSON.stringify({action:'create', title:'Plan', note:'Plan', elements}), true);
  for (const record of records) {
    if (record.type === 'finish') {
      const patches = framePatches(design.changes, design.ids());
      if (patches.length) design.accept({ type:'upsert', elements:patches });
    }
    design.accept(record);
  }
  return design.changes;
}

it('keeps native frames with group children and inverse card membership', () => {
  const result = decode([{...frame, children:['g']}, {...box, groupIds:['g']},
    {...box, id:'seat', frameId:'room', cardContent:{title:'Seat'}}]);
  expect(result.get('room')).toMatchObject({type:'frame', children:['desk','seat','seat__card_title']});
  expect(result.get('desk')?.frameId).toBe('room');
  expect(result.get('seat__card_title')?.frameId).toBe('room');
});
it('preserves explicit paths and avoids heading ID collisions', () => {
  const edge = {id:'edge',type:'arrow',x:500,y:100,points:[[0,0],[40,0]],start:{id:'room'}};
  const result = decode([frame, edge, {...box,id:'room__frameHeading0'}]);
  expect(result.get('edge')).toMatchObject(edge);
  expect(result.get('room__frameHeading0')?.type).toBe('rectangle');
  expect(result.get('room__frameHeading1')?.text).toBe('Room');
});
it('keeps edits strict and rejects ambiguous, nested and dangling references', () => {
  expect(()=>decode([frame],false)).toThrow();
  expect(()=>decode([{...frame,children:['desk']},{...frame,id:'other'},{...box,frameId:'other'}])).toThrow('归属冲突');
  expect(()=>decode([{...frame,children:['other']},{...frame,id:'other'}])).toThrow('嵌套');
  expect(()=>decode([{...frame,children:['missing']}])).toThrow();
});
