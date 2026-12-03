import { expect, it } from 'vitest';
import { separateFieldTables } from './fieldTableLayout';
import type { NativeSkeleton } from './protocol';
const declarations: NativeSkeleton[] = [
  { id: 'upper', type: 'rectangle', x: 0, y: 0, width: 200, height: 100 },
  { id: 'lower', type: 'rectangle', x: 0, y: 160, width: 200, height: 100 },
  { id: 'rel', type: 'arrow', x: 0, y: 0, connection: { start: { id: 'upper', side: 'bottom' }, end: { id: 'lower', side: 'top' } } },
];
const scene = [
  { ...declarations[0], height: 220 }, { id: 'upper-text', type: 'text', x: 10, y: 10, containerId: 'upper', text: 'Book\nPK isbn VARCHAR' },
  { ...declarations[1] }, { id: 'lower-text', type: 'text', x: 10, y: 170, containerId: 'lower', text: 'Copy\nPK copy_id INT' },
];
it('makes room for measured field-table growth before the relation is constructed', () => {
  const result = separateFieldTables(scene, declarations, 'ER 图');
  expect(result.find(e => e.id === 'lower')?.y).toBe(264);
  expect(result.find(e => e.id === 'lower-text')?.y).toBe(274);
  expect(result.find(e => e.id === 'upper')?.y).toBe(0);
  expect(separateFieldTables(result, declarations, 'ER 图')).toEqual(result);
});
it('leaves unrelated diagram types and manual overlapping orders intact', () => {
  expect(separateFieldTables(scene, declarations, 'RAG 流程')).toBe(scene);
  const overlapping = declarations.map(e => e.type === 'rectangle' && e.id === 'lower' ? { ...e, y: 60 } : e);
  expect(separateFieldTables(scene, overlapping, 'ER 图')).toBe(scene);
});
