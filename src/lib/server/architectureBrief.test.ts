import {expect,it} from 'vitest';
import {architectureBrief} from './architectureBrief';
import {cardGuide, diagramDraftContract} from './nativeSceneContract';
import {NativeSceneDecoder} from '../excalidraw/native/sceneStream';

it('keeps mixed notations, directed style requests and free drawing on the general contract',()=>{
  for (const p of ['架构图，指定颜色','C4 architecture','架构与时序图','organization chart','a sketch of a book']) {
    expect(architectureBrief(p)).toBeUndefined();
  }
});

it('allows free composition and decodes both bound connectors and optional artwork',()=>{
  const prompt = architectureBrief('创建分布式服务架构图')!;
  expect(prompt).not.toMatch(/column[s]? with|row pitch/);
  const connection=JSON.parse(diagramDraftContract.match(/Bound: (\{.*?\}) with/)![1]);
  const cardContent=JSON.parse(cardGuide.match(/cardContent: (\{.*?\}), no/)![1]);
  const parts = [
    {type:'rectangle',id:'a',x:0,y:0,width:240,height:140,cardContent},
    {type:'ellipse',id:'b',x:340,y:0,width:120,height:80},connection,
  ];
  const records=new NativeSceneDecoder(true).feed(JSON.stringify({action:'create',title:'Title',note:'test',elements:parts}),true);
  const shapes=records.flatMap(r=>r.type==='upsert'?r.elements:[]);
  expect(shapes.find(e=>e.id==='a')?.contentSlots?.title).toBeTruthy();
  expect(shapes.some(e=>e.type==='library')).toBe(true);
});
