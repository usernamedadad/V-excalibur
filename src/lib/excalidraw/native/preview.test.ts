import { expect, it } from 'vitest';
import { NativePreview } from './preview';

const title = { id: 'title', type: 'text', x: 0, y: 0, width: 160, height: 32, text: 'Start here' };
const node = { id: 'node', type: 'rectangle', x: 200, y: 0, width: 120, height: 64 };
it('updates strokes, arrowheads and bindings even when geometry is unchanged',()=>{
 const preview=new NativePreview();preview.accept([{...node,strokeWidth:1}],[]);
 expect(preview.accept([{...node,strokeWidth:4}],[])?.[0].strokeWidth).toBe(4);
 const arrow={id:'a',type:'arrow',x:0,y:100,width:80,height:0,points:[[0,0],[80,0]],endArrowhead:'arrow'};
 const links=new NativePreview();links.accept([arrow],[]);
 expect(links.accept([{...arrow,endArrowhead:'triangle'}],[])?.[0].endArrowhead).toBe('triangle');
});
it('continues a character drawing when a sock intentionally covers part of its leg',()=>{
 const leg={id:'leg',type:'line',x:210,y:370,width:0,height:60,points:[[0,0],[0,60]],groupIds:['character']};
 const sock={id:'sock',type:'rectangle',x:200,y:400,width:20,height:25,fillStyle:'solid',backgroundColor:'#fff',groupIds:['character']};
 const body={id:'body',type:'rectangle',x:150,y:100,width:200,height:220,fillStyle:'solid',backgroundColor:'#ff0',groupIds:['character']};
 const preview=new NativePreview();preview.accept([leg],[]);
 expect(preview.accept([leg,sock],[])).toEqual([leg,sock]);
 expect(preview.accept([leg,sock,body],[])).toEqual([leg,sock,body]);
 const connector={...leg,id:'link',type:'arrow'};
 expect(new NativePreview().accept([connector,sock],[])?.some(e=>e.id==='link')).not.toBe(true);
});

it('shows readable additions and accepts safe layout updates while output continues', () => {
  const preview = new NativePreview();
  expect(preview.accept([title], [])).toEqual([title]);
  expect(preview.accept([{ ...title, versionNonce: 8 }, node], [])).toHaveLength(2);
  expect(preview.accept([{ ...title, x: 360 }, node], [])).toEqual([{...title,x:360},node]);
  expect(preview.accept([title, node, { ...node, id: 'next', x: 360 }], [])).toHaveLength(3);
});

it('moves a component and its new caption together instead of locking the first draft forever', () => {
  const preview = new NativePreview();
  const initial = { ...node, groupIds: ['subject'] };
  preview.accept([initial], []);
  const moved = { ...initial, x: 600 };
  const related = { ...title, id: 'decoration', groupIds: ['subject'], x: 680 };
  const crossing = { ...node, id: 'cover', x: 160 };
  const independent = { ...node, id: 'other', x: 400 };
  expect(preview.accept([moved, related, crossing, independent], [])).toEqual([moved,related,crossing,independent]);
});

it('holds a batch that introduces text overlap or a line through existing text', () => {
  const overlap = { ...title, id: 'overlap', x: 10 };
  const crossing = { id: 'path', type: 'arrow', x: -10, y: 16, points: [[0, 0], [200, 0]] };
  expect(new NativePreview().accept([title, overlap, node], [])).toEqual([node]);
  expect(new NativePreview().accept([title, crossing, node], [])).toEqual([title, node]);
  const preview = new NativePreview();
  preview.accept([title], []);
  expect(preview.accept([title, node, overlap], [])).toEqual([title, node]);
});

it('streams a clear node while holding a late filled rectangle that covers the title', () => {
  const cover = { ...node, id: 'cover', x: -5, y: -5, width: 170, fillStyle: 'solid', backgroundColor: '#faa' };
  const preview = new NativePreview();
  preview.accept([title], []);
  expect(preview.accept([title, cover, node], [])).toEqual([title, node]);
  expect(new NativePreview().accept([cover, title], [])).toHaveLength(2);
  const reordered = new NativePreview();
  reordered.accept([cover, title], []);
  expect(reordered.accept([title, cover, node], [])).toEqual([cover, title, node]);
});

it('allows a link and an independent safe layout update in the same batch', () => {
  const right = { ...node, id: 'right', x: 520 };
  const unrelated = { ...node, id: 'unrelated', y: 240 };
  const path = { id: 'path', type: 'arrow', x: 320, y: 32, width: 200, height: 0,
    points: [[0, 0], [200, 0]], startBinding: { elementId: node.id }, endBinding: { elementId: right.id } };
  const boundElements = [{ id: path.id, type: 'arrow' }];
  const preview = new NativePreview();
  preview.accept([node, right, unrelated], []);
  const next = preview.accept([{ ...node, boundElements }, { ...right, boundElements }, { ...unrelated, y: 280 }, path], []);
  expect(next).toEqual([{ ...node, boundElements }, { ...right, boundElements }, {...unrelated,y:280}, path]);
});

it('streams edits in separate batches and ignores existing problems on the original canvas', () => {
  const existingOverlap = { ...title, id: 'caption', x: 10 };
  const original = [title, existingOverlap, node];
  const preview = new NativePreview();
  expect(preview.accept(original, original)).toBeUndefined();
  const revised = { ...title, text: 'New title' };
  expect(preview.accept([revised, existingOverlap, node], original)).toHaveLength(3);
  expect(preview.accept([revised, existingOverlap, { ...node, x: 350 }], original)).toHaveLength(3);
  expect(preview.accept([title, existingOverlap, node], original)).toEqual(original);
});
