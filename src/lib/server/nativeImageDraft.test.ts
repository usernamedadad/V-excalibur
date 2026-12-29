import {expect,it,vi} from 'vitest';
import {NativeImageDraftError,validateImageDraft} from './nativeImageDraft';

const scene=(elements:unknown[])=>JSON.stringify({action:'create',note:'Image reference',title:'API Gateway',elements});
const corrected=scene([{id:'gateway',type:'rectangle',x:10,y:10,width:160,height:70,label:{text:'API Gateway'}}]);

it('accepts a complete native image scene without another model request',async()=>{
  const correct=vi.fn();const records=await validateImageDraft(corrected,correct);
  expect(records.at(-1)).toMatchObject({type:'finish',title:'API Gateway'});expect(correct).not.toHaveBeenCalled();
});

it('accepts an unambiguous primitive list without changing its geometry or making another request',async()=>{
  const elements=[{id:'gateway',type:'rectangle',x:10,y:20,width:160,height:70,label:{text:'API Gateway'}}];
  const correct=vi.fn();const records=await validateImageDraft(JSON.stringify(elements),correct,'电商架构');
  expect(records.at(-1)).toMatchObject({type:'finish',title:'电商架构'});
  expect(records.flatMap(record=>record.type==='upsert'?record.elements:[])[0]).toMatchObject(elements[0]);
  expect(correct).not.toHaveBeenCalled();
});

it.each([
  {elements:[{id:'gateway',type:'library',libraryItemId:'shield-check',x:10,y:10,width:160,height:70}]},
  {elements:[{id:'gateway',type:'rectangle',x:10,y:10,width:160,height:70,label:{text:'API Gateway'},children:['missing-title']}]},
])('corrects invented catalog entries or dangling children once using the actual validation reason',async ({elements})=>{
  const correct=vi.fn().mockResolvedValue(corrected);
  const records=await validateImageDraft(scene(elements),correct);
  expect(correct).toHaveBeenCalledOnce();expect(correct).toHaveBeenCalledWith(expect.stringMatching(/候选清单之外|无效引用/));
  expect(records.flatMap(record=>record.type==='upsert'?record.elements:[]).some(element=>element.type==='library')).toBe(false);
});

it('downgrades persistent unknown library references on the second response without a third call, while still rejecting empty output',async()=>{
  const invalid=scene([{id:'gateway',type:'library',libraryItemId:'invented',x:0,y:0,width:100,height:50}]);
  const correct=vi.fn().mockResolvedValue(invalid);
  const records=await validateImageDraft(invalid,correct);
  expect(correct).toHaveBeenCalledOnce();
  expect(records.flatMap(r=>r.type==='upsert'?r.elements:[])).toContainEqual(expect.objectContaining({id:'gateway',type:'rectangle'}));
  const broken=vi.fn().mockResolvedValue('{}');
  await expect(validateImageDraft('{}',broken)).rejects.toBeInstanceOf(NativeImageDraftError);
  expect(broken).toHaveBeenCalledOnce();
});

it('preserves provider errors and cancellation instead of disguising them as image decoding failures',async()=>{
  const failure=new DOMException('cancelled','AbortError');
  await expect(validateImageDraft('{}',async()=>{throw failure;})).rejects.toBe(failure);
});
