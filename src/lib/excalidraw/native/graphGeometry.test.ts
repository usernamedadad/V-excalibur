import { expect, it } from 'vitest';
import { assertNativeGraphGeometry } from './graphGeometry';
import { skeletonSchema } from './protocol';
import { NativeDesign } from './design';

const parse = (values: unknown[]) => values.map(value => skeletonSchema.parse(value));
const graph = [
  { id: 'a', type: 'rectangle', x: 100, y: 100, width: 100, height: 80 },
  { id: 'b', type: 'rectangle', x: 100, y: 300, width: 100, height: 80 },
  { id: 'edge', type: 'arrow', connection: { start: { id: 'a', side: 'bottom' }, end: { id: 'b', side: 'top' } } },
];
const displaced = { id: 'return', type: 'arrow', x: 300, y: 0, points: [[0, -32], [0, 340], [-100, 340]] };
it('catches remote endpoints without rewriting valid outside return corridors', () => {
  expect(() => assertNativeGraphGeometry(parse([...graph, displaced]))).toThrow('return');
  expect(() => assertNativeGraphGeometry(parse([...graph, { ...displaced, x: 200, y: 340,
    points: [[0, 0], [240, 0], [240, -200], [0, -200]] }]))).not.toThrow();
});
it('leaves independent illustrations, grouped arrows and rotated drawings alone', () => {
  expect(() => assertNativeGraphGeometry(parse([displaced]))).not.toThrow();
  expect(() => assertNativeGraphGeometry(parse([...graph, { ...displaced, groupIds: ['sketch'] }]))).not.toThrow();
  expect(() => assertNativeGraphGeometry(parse([...graph, { ...displaced, angle: .2 }]))).not.toThrow();
});
it('identifies multiple independent invalid connectors in the same correction turn', () => {
  const inward = { id:'other',type:'arrow',x:250,y:340,points:[[0,0],[-100,0]] };
  expect(()=>assertNativeGraphGeometry(parse([...graph,displaced,inward]))).toThrow(/return[\s\S]+other/);
});
it('rejects a graph message ending inside a node while preserving contained illustration strokes', () => {
  const arrow = { id: 'inward', type: 'arrow', x: 250, y: 340, points: [[0, 0], [-100, 0]] };
  expect(() => assertNativeGraphGeometry(parse([...graph, arrow]))).toThrow('穿入节点内部');
  expect(() => assertNativeGraphGeometry(parse([...graph, { ...arrow, x: 140,
    points: [[0, 0], [20, 0]] }]))).not.toThrow();
});
it('rejects a resolved connection to a line before it can reach the browser', () => {
  const design = new NativeDesign();
  design.accept({ type: 'upsert', elements: parse([graph[2]]) });
  expect(() => design.assertRenderable()).not.toThrow();
  design.accept({ type: 'upsert', elements: parse([graph[0], { id: 'b', type: 'line', x: 100, y: 300, points: [[0, 0], [40, 50]] }]) });
  expect(() => design.assertRenderable()).toThrow('不可绑定');
});

// Shape-only containment misclassified a service's enclosing region as a leaf
// in a captured deployment drawing. The raw arrow intentionally retains its
// authored turns, styles and unbound coordinates.
const regions = [
  {id:'zoneA',type:'rectangle',x:0,y:0,width:180,height:250},
  {id:'zoneB',type:'rectangle',x:240,y:0,width:180,height:250},
];
const icons = [
  {id:'service1',type:'library',libraryItemId:'one',x:40,y:60,width:64.28,height:64.54},
  {id:'service2',type:'library',libraryItemId:'two',x:280,y:150,width:64.46,height:64.39},
];
const declared = {id:'explicit',type:'arrow',connection:{start:{id:'service2'},end:{id:'service1'}}};
const path = {id:'authored',type:'arrow',x:104,y:92,strokeStyle:'dashed',
  points:[[0,0],[0,0],[100,0],[100,36],[208,36],[208,58]]};
it('keeps valid authored icon-to-icon contours and bends inside otherwise empty region rectangles', () => {
  const input=parse([...regions,...icons,declared,path]), before=structuredClone(input);
  expect(()=>assertNativeGraphGeometry(input)).not.toThrow();
  expect(input).toEqual(before);
});
it('still rejects ambiguous, hidden, rotated, distant, or inward-facing artwork as proof of a valid endpoint', () => {
  const rejects=(items:unknown[])=>expect(()=>assertNativeGraphGeometry(parse([...regions,...items,declared,path]))).toThrow('authored');
  rejects([icons[0],{...icons[0],id:'duplicate'},icons[1]]);
  rejects([{...icons[0],opacity:0},icons[1]]);
  rejects([{...icons[0],angle:.2},icons[1]]);
  rejects([{...icons[0],x:100},icons[1]]);
  rejects([{...icons[0],x:104},icons[1]]);
});
