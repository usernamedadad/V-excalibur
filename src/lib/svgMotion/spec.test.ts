import {expect,it} from 'vitest';
import {motionEffectsSchema} from './spec';
import {NativeDesign} from '../excalidraw/native/design';
import {recordSchema} from '../excalidraw/native/protocol';
import {nativeMotion,storeNativeMotion,nativeMotionMembers} from './native';

const effects=[{type:'scale' as const,from:1,to:1.1,duration:1200}];
it('rejects scripts, arbitrary attributes, unbounded animation and duplicate effect types',()=>{
  expect(motionEffectsSchema.safeParse([{type:'path',pathId:'edge',duration:0}]).success).toBe(false);
  expect(motionEffectsSchema.safeParse([{...effects[0],onbegin:'alert(1)'}]).success).toBe(false);
  expect(motionEffectsSchema.safeParse([...effects,...effects]).success).toBe(false);
});
it('defers forward animation paths but rejects invalid paths at completion',()=>{
  const design=new NativeDesign();
  const shape=recordSchema.parse({type:'upsert',elements:[{id:'packet',type:'ellipse',x:0,y:0,width:10,height:10,
    motion:[{type:'path',pathId:'edge',duration:1500}]}]});
  design.accept(shape);design.assertRenderable();
  expect(design.ready(design.changes.get('packet')!)).toBe(false);
  design.accept(recordSchema.parse({type:'upsert',elements:[{id:'edge',type:'line',x:0,y:0,points:[[0,0],[100,0]]}]}));
  design.accept({type:'finish',title:'动画'});expect(design.ready(design.changes.get('packet')!)).toBe(true);
});
it('stores animation without moving native geometry and preserves unrelated custom data through edits',()=>{
  const source=[{id:'server',type:'rectangle',x:40,y:50,width:120,height:90,customData:{user:'kept'}}];
  const base=structuredClone(source),result=storeNativeMotion(source,[{...source[0],motion:effects}],new Map());
  expect(source).toEqual(base);expect(result[0]).toMatchObject({x:40,y:50,customData:{user:'kept',vexMotion:effects}});
  const edited=storeNativeMotion([{...source[0],x:80}],[{id:'server',type:'rectangle',x:80}],new Map(result.map(e=>[e.id,e])));
  expect(nativeMotion(edited[0])).toEqual(effects);
  const cleared=storeNativeMotion(edited,[{id:'server',type:'rectangle',motion:null}],new Map(result.map(e=>[e.id,e])));
  expect(nativeMotion(cleared[0])).toBeUndefined();expect(cleared[0].customData).toMatchObject({user:'kept'});
});
it('moves only owned artwork, stock parts and bound labels, not unrelated nodes',()=>{
  const elements=[{id:'a',type:'rectangle',groupIds:['art']},{id:'eye',type:'ellipse',groupIds:['art']},
    {id:'label',type:'text',containerId:'a'},{id:'b',type:'rectangle'}];
  expect([...nativeMotionMembers('a',elements)]).toEqual(['a','eye','label']);
});
it('validates inherited animations against the final scene after removal or a path type change',()=>{
  const base=[{id:'packet',type:'ellipse',x:0,y:0,width:10,height:10,
    customData:{vexMotion:[{type:'path',pathId:'edge',duration:1200}]}},
    {id:'edge',type:'line',x:0,y:0,width:100,height:0,points:[[0,0],[100,0]]}];
  const changed=new NativeDesign(base);changed.accept({type:'remove',ids:['edge']});
  changed.accept(recordSchema.parse({type:'upsert',elements:[{id:'packet',type:'ellipse',x:20,y:0,width:10,height:10}]}));
  expect(()=>changed.accept({type:'finish',title:'删除了路径'})).toThrow('不是实际连线');
  const replaced=new NativeDesign(base);
  replaced.accept(recordSchema.parse({type:'upsert',elements:[{id:'edge',type:'rectangle',x:0,y:0,width:100,height:50}]}));
  expect(()=>replaced.accept({type:'finish',title:'路径改成矩形'})).toThrow('不是实际连线');
  const removed=new NativeDesign(base);removed.accept({type:'remove',ids:['edge']});
  removed.accept(recordSchema.parse({type:'upsert',elements:[{id:'packet',type:'ellipse',x:20,y:0,width:10,height:10,motion:null}]}));
  expect(()=>removed.accept({type:'finish',title:'明确移除动画'})).not.toThrow();
});
