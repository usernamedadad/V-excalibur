import {expect,it} from 'vitest';
import type {ExcalidrawElement} from '@excalidraw/excalidraw/element/types';
import fixture from '@/test/fixtures/native/rag-shared-library.json';
import {expandLibraryElements} from '../library/instantiate';
import {recordSchema} from './protocol';
import {fitNativeLayout} from './layoutConstraints';
import type {SceneElement} from './design';

it('does not stretch the online region over the offline database when replaying its invisible stock reference',()=>{
  const record=recordSchema.parse({type:'upsert',elements:fixture.elements});
  if(record.type!=='upsert')throw new Error('Expected upsert fixture');
  const changes=record.elements;
  const stock=[{id:'stock',type:'rectangle',x:0,y:0,width:60,height:60,opacity:100,groupIds:[],boundElements:[]}] as unknown as ExcalidrawElement[];
  const measured:SceneElement[]=changes.flatMap(element=>element.type==='library'
    ?expandLibraryElements(element,stock,[0,0,60,60])
    :[{...element,width:element.width??100,height:element.height??24}]);
  const result=fitNativeLayout(measured,changes,e=>[Number(e.x),Number(e.y),Number(e.x)+Number(e.width),Number(e.y)+Number(e.height)]);
  const online=result.find(e=>e.id==='online-region')!,original=changes.find(e=>e.id==='online-region')!;
  expect(online.x).toBe(original.x);
  expect(result.filter(e=>(e.customData as {autoFlowLibrary?:{instanceId?:string}}|undefined)?.autoFlowLibrary?.instanceId==='vector-db-ref')
    .every(e=>e.opacity===0)).toBe(true);
});
