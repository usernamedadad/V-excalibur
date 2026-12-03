import { expect, it } from 'vitest';
import { fitFieldTableContents } from './fieldTableContents';
import type { NativeSkeleton } from './protocol';
import type { SceneElement } from './design';

it('reserves a wrapped entity header before free field rows and groups them for native editing', () => {
  const declarations: NativeSkeleton[] = [
    { id: 'book', type: 'rectangle', x: 0, y: 0, width: 200, height: 100, label: { text: '书目 (Bibliographic Record)' } },
    { id: 'key', type: 'text', x: 12, y: 30, text: 'PK isbn VARCHAR(20)' },
    { id: 'name', type: 'text', x: 12, y: 55, text: 'title VARCHAR(200)' },
  ];
  const scene: SceneElement[] = [
    { ...declarations[0] }, { id: 'heading', type: 'text', containerId: 'book', x: 10, y: 5, width: 180, height: 48, text: '书目\n(Bibliographic Record)' },
    { ...declarations[1], width: 208, height: 20 }, { ...declarations[2], width: 180, height: 20 },
    { id: 'multiplicity', type: 'text', x: 210, y: 40, text: '1' },
  ];
  const result = fitFieldTableContents(scene, declarations, new Set(['book']));
  expect(result.elements.find(e => e.id === 'key')?.y).toBe(65);
  expect(result.elements.find(e => e.id === 'book')?.width).toBe(234);
  expect(result.elements.find(e => e.id === 'book')?.height).toBe(124);
  expect(result.elements.find(e => e.id === 'key')?.groupIds).toEqual(['autoflow-field-table-book']);
  expect(result.elements.find(e => e.id === 'multiplicity')).toEqual(scene[4]);
  expect(fitFieldTableContents(result.elements, declarations, new Set(['book'])).elements).toEqual(result.elements);
});
