import {expect,it} from 'vitest';
import {architectureBrief} from './architectureBrief';
import {NativeSceneDecoder} from '../excalidraw/native/sceneStream';

it('keeps mixed notations, directed style requests and free drawing on the general contract',()=>{
  for (const p of ['架构图，指定颜色','C4 architecture','架构与时序图','organization chart','a sketch of a book']) {
    expect(architectureBrief(p)).toBeUndefined();
  }
});

it('compiles the overview prompt examples through the actual native scene decoder',()=>{
  const prompt = architectureBrief('创建分布式服务架构图')!;
  const parts = prompt.split('\n').filter(line=>/^\d\. [A-Za-z]+: \{/.test(line))
    .map(line=>JSON.parse(line.slice(line.indexOf('{'),line.lastIndexOf('}')+1)));
  expect(parts).toHaveLength(3);
  const records=new NativeSceneDecoder(true).feed(JSON.stringify({action:'create',title:'Title',note:'test',elements:parts}),true);
  const shapes=records.flatMap(r=>r.type==='upsert'?r.elements:[]);
  expect(shapes.find(e=>e.id==='a')?.contentSlots?.title).toBeTruthy();
  expect(shapes.some(e=>e.type==='library')).toBe(true);
});
