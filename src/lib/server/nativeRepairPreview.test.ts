import { expect, it } from 'vitest';
import { NativeDesign } from '@/lib/excalidraw/native/design';
import { NativeDraftRepair } from './nativeDraftRepair';
import { nativeRepairPreview } from './nativeRepairPreview';
const shape = (id: string) => ({ id, type: 'rectangle' as const, x: 0, y: 0, width: 100, height: 80 });
it('keeps the previous preview while a full replacement correction is still arriving', () => {
  const original = new NativeDesign();
  original.accept({ type: 'upsert', elements: [shape('a'), shape('b')] });
  const repair = new NativeDraftRepair(original, 'create'), replacement = new NativeDesign();
  replacement.accept({ type: 'upsert', elements: [{ id: 'heading', type: 'text', x: 0, y: 0, text: '标题' }] });
  expect(nativeRepairPreview(replacement, repair, 'create', [], [], [])).toBeUndefined();
});
it('withholds unresolved patches then previews corrected subjects before finish without mutating the draft', () => {
  const draft = new NativeDesign();
  draft.accept({ type: 'upsert', elements: [shape('art'), { ...shape('card'), children: ['typo'] }] });
  const repair = new NativeDraftRepair(draft, 'create');
  const correction = new NativeDesign(repair.scene);
  expect(nativeRepairPreview(correction, repair, 'edit', [], [], [])).toBeUndefined();
  correction.accept({ type: 'upsert', elements: [{ ...shape('card'), children: ['art'] }] });
  const records = nativeRepairPreview(correction, repair, 'edit', [], [], [])!;
  expect(records[0]).toEqual({ type: 'action', action: 'create' });
  expect(records.flatMap(r => r.type === 'upsert' ? r.elements.map(e => e.id) : [])).toEqual(['art', 'card']);
  expect(draft.changes.get('card')?.children).toEqual(['typo']);
  correction.accept({ type: 'upsert', elements: [shape('next')] });
  expect(correction.changes.has('next')).toBe(true);
});
it('retains already valid relationship arrows and their ownership during a correction', () => {
  const design = new NativeDesign();
  design.accept({ type: 'upsert', elements: [shape('a'), shape('b'),
    { id: 'edge', type: 'arrow', x: 0, y: 0, connection: { start: { id: 'a', side: 'right' }, end: { id: 'b', side: 'left' } } },
    { ...shape('region'), children: ['a', 'b', 'edge'] }] });
  const records = nativeRepairPreview(design, undefined, 'create', [], [], [])!;
  const preview = new NativeDesign(); records.forEach(record => preview.accept(record));
  expect(preview.changes.has('edge')).toBe(true);
  expect(preview.changes.get('region')?.children).toEqual(['a', 'b', 'edge']);
  expect(() => preview.accept({ type: 'finish', title: '预览' })).not.toThrow();
});
it('keeps the existing link visible while only a node label is corrected',()=>{
 const draft=new NativeDesign();
 draft.accept({type:'upsert',elements:[shape('a'),{...shape('b'),x:200},
  {id:'edge',type:'arrow',x:0,y:0,connection:{start:{id:'a',side:'right'},end:{id:'b',side:'left'}}}]});
 const repair=new NativeDraftRepair(draft,'create'),correction=new NativeDesign(repair.scene);
 correction.accept({type:'upsert',elements:[{...shape('a'),label:{text:'修改后的名称'}}]});
 const records=nativeRepairPreview(correction,repair,'edit',[],[],[])!;
 expect(records.flatMap(r=>r.type==='upsert'?r.elements.map(e=>e.id):[])).toContain('edge');
});
