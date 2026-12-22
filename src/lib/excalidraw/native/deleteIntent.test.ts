import {test,expect} from 'vitest';
import {directDelete,directDeleteEvents} from './deleteIntent';
import {recordSchema} from './protocol';
const scene=[{id:'one',type:'rectangle'},{id:'two',type:'rectangle'},
  {id:'label',type:'text',originalText:'OCR worker',containerId:'one'},{id:'other-label',type:'text',text:'Gateway',containerId:'two'}];
test.each(['删除','请把选中的节点删掉','删掉这个节点','delete this node','remove the selected nodes'])('%s uses only the current selection',prompt=>{
  expect(directDelete(prompt,scene,['one','two'])).toEqual({kind:'remove',ids:['one','two']});
  expect(directDelete(prompt,scene,[])).toEqual({kind:'clarify',why:'select'});
});
test.each(['删除「OCR worker」节点','Delete the OCR worker node','remove node named OCR worker','把 OCR worker 节点删掉'])('%s matches the bound caption exactly',prompt=>{
 expect(directDelete(prompt,scene,[])).toEqual({kind:'remove',ids:['one']});
 expect(directDelete(prompt,scene,['two'])).toEqual({kind:'clarify',why:'scope'});
});
test('never deletes random, locked-scope or neighboring objects on an uncertain match',()=>{
  expect(directDelete('删除',[],[])).toEqual({kind:'clarify',why:'empty'});
  expect(directDelete('删除 OCR 节点',scene,[])).toEqual({kind:'clarify',why:'missing'});
  const duplicate=[...scene,{id:'d2',type:'text',text:'OCR worker',containerId:'two'}];
  expect(directDelete('删除 OCR worker 节点',duplicate,[])).toEqual({kind:'clarify',why:'duplicate'});
  expect(directDelete('删除 OCR worker 节点',[{id:'t',type:'text',text:'OCR worker'}],[])).toEqual({kind:'clarify',why:'selectNode'});
});
test.each(['不要删除','先画一张图','删除 Gateway 并重新布局','Remove Gateway and connect the other nodes','delete unless safe, then move the node'])('%s does not swallow compound or negative edits',prompt=>{
 expect(directDelete(prompt,scene,['two'])).toBeNull();
});
test('local events honor the same bounded edit protocol, without upserts',()=>{
 const ids=Array.from({length:450},(_,i)=>'id'+i);const events=directDeleteEvents(ids,'Example');
 expect(events.flatMap(e=>e.type==='record'&&e.record.type==='remove'?e.record.ids:[])).toEqual(ids);
 expect(events.at(-1)?.type).toBe('complete');
 for(const e of events)if(e.type==='record')expect(recordSchema.safeParse(e.record).success).toBe(true);
});