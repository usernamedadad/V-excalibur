import { expect, it } from 'vitest';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import { libraryVisualProfile, describeLibraryStyle } from './visualStyle';
import { expandLibraryElements } from './instantiate';
import { designLibraryItemSchema } from './metadata';
import { nativeLibraryContext } from '@/lib/server/nativeLibraryContext';

const template = [
  { id: 'head', type: 'ellipse', x: 0, y: 0, width: 30, height: 30, strokeColor: '#1e1e1e', backgroundColor: 'transparent', strokeWidth: 1, groupIds: [], boundElements: null },
  { id: 'body', type: 'line', x: 0, y: 30, width: 30, height: 30, points: [[0, 0], [15, 30], [30, 0]], strokeColor: '#1e1e1e', backgroundColor: 'transparent', groupIds: [], boundElements: null },
  { id: 'label', type: 'text', x: 0, y: 65, width: 30, height: 20, fontSize: 16, text: 'User', strokeColor: '#1e1e1e', groupIds: [], boundElements: null },
];
const placement = { id: 'person', libraryItemId: 'lib-it-12', x: 100, y: 100, width: 60, height: 170,
  strokeColor: '#3976b8', backgroundColor: '#e3efff', strokeWidth: 1.2, roughness: 1 };
const expand = (source = template, input = placement) => expandLibraryElements(input, source as unknown as ExcalidrawElement[], [0, 0, 30, 85]);
it('can coordinate stroke weight and roughness without changing an existing palette', () => {
  const parts = expand(template, { ...placement, strokeColor: undefined, backgroundColor: undefined, strokeWidth: 2, roughness: 0 } as never);
  expect(parts[1]).toMatchObject({ strokeColor: '#1e1e1e', backgroundColor: 'transparent', strokeWidth: 2, roughness: 0 });
  expect(parts[0]).toMatchObject({ strokeColor: 'transparent', backgroundColor: 'transparent' });
  const branded = expand(template, { ...placement, libraryItemId: 'lib-logos-4', strokeColor: undefined, backgroundColor: undefined, strokeWidth: 2 } as never);
  expect(branded[1].strokeWidth).toBe(1);
});

it('describes appearance without inferring meaning, preserving the formal candidate transport', () => {
  const description = describeLibraryStyle('lib-it-12', template);
  expect(description).toContain('outline'); expect(description).toContain('includes text'); expect(description).toContain('may follow scene');
  const candidate = designLibraryItemSchema.parse({ libraryItemId: 'lib-it-12', name: 'User', width: 30, height: 85, visualStyle: description });
  const context = nativeLibraryContext([candidate]);
  expect(context).toMatchObject({ columns: ['libraryItemId', 'name', 'width', 'height', 'visualStyle'], rows: [['lib-it-12', 'User', 30, 85, description]] });
});
it('styles only cloned neutral generic artwork, retaining geometry, labels and invisible endpoints', () => {
  const original = structuredClone(template), parts = expand();
  expect(parts[0]).toMatchObject({ strokeColor: 'transparent', backgroundColor: 'transparent' });
  expect(parts[1]).toMatchObject({ strokeColor: '#3976b8', backgroundColor: '#e3efff', strokeWidth: 1.2, roughness: 1 });
  expect(parts[2].backgroundColor).toBe('transparent'); // Open illustration strokes stay open.
  expect(parts[3]).toMatchObject({ text: 'User', fontSize: 32, strokeColor: '#3976b8' });
  expect(template).toEqual(original);
  const ordinary = expand(template, { ...placement, strokeColor: undefined, backgroundColor: undefined } as never);
  for (let i = 1; i < parts.length; i++) {
    for (const field of ['id', 'type', 'x', 'y', 'width', 'height', 'points', 'groupIds', 'text']) expect(parts[i][field]).toEqual(ordinary[i][field]);
  }
});
it('preserves branded, personal and multicolour identity even when the model requests tinting', () => {
  for (const libraryItemId of ['lib-logos-4', 'lib-architecture-1', 'lib-azure-9', 'personal-custom']) {
    expect(libraryVisualProfile(libraryItemId, template).adaptable).toBe(false);
    expect(expand(template, { ...placement, libraryItemId })[1].strokeColor).toBe('#1e1e1e');
  }
  const multicolour = structuredClone(template); multicolour[0].backgroundColor = '#ff0000';
  expect(libraryVisualProfile('lib-it-12', multicolour).adaptable).toBe(false);
  expect(expand(multicolour)[1].backgroundColor).toBe('#ff0000');
});
