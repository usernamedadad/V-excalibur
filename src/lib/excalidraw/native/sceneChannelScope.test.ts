import {expect,it} from 'vitest';
import {NativeDesign} from './design';
import {skeletonSchema} from './protocol';
const arrow=skeletonSchema.parse({id:'return',type:'arrow',connection:{start:{id:'a',side:'left'},end:{id:'b',side:'left'},channels:[{axis:'x',side:'min',of:['scene'],gap:40}]}});
const node=(id:string)=>skeletonSchema.parse({id,type:'rectangle',x:0,y:0,width:100,height:60});
it('accepts the actual repair response without turning the canvas scope into a missing node',()=>{
 const design=new NativeDesign();design.accept({type:'upsert',elements:[node('a'),node('b'),arrow]});
 expect(()=>design.accept({type:'finish',title:'审批流程'})).not.toThrow();
 expect(design.changes.get('return')?.connection?.channels?.[0].of).toBe('scene');
});
it('preserves a real element named scene and still rejects genuinely missing channel references',()=>{
 const actual=new NativeDesign();actual.accept({type:'upsert',elements:[node('a'),node('b'),node('scene'),arrow]});
 actual.accept({type:'finish',title:'图'});expect(actual.changes.get('return')?.connection?.channels?.[0].of).toEqual(['scene']);
 const missing=new NativeDesign();missing.accept({type:'upsert',elements:[node('a'),node('b'),skeletonSchema.parse({...arrow,connection:{...arrow.connection!,channels:[{axis:'x',side:'min',of:['absent'],gap:40}]}})]});
 expect(()=>missing.accept({type:'finish',title:'图'})).toThrow('absent');
});
