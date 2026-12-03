import {expect,it} from 'vitest';
import {NativeDesign} from '@/lib/excalidraw/native/design';
import {NativeDraftRepair} from './nativeDraftRepair';
import {nativeDraftCompletion} from './nativeDraftCompletion';
it('distinguishes an accepted streamed prefix from referenced subjects that were never decoded',()=>{
 const design=new NativeDesign();design.accept({type:'upsert',elements:[{id:'region',type:'rectangle',x:0,y:0,width:400,height:200,children:['client','partner']},
  {id:'client',type:'rectangle',x:20,y:20,width:100,height:60,label:{text:'客户端'}}]});
 const value=JSON.parse(nativeDraftCompletion(new NativeDraftRepair(design,'create')));
 expect(value.acceptedDraftIds).toContain('client');expect(value.acceptedDraftIds).not.toContain('partner');
 expect(value.unresolvedReferences).toEqual([{owner:'region',missing:['partner']}]);
});
