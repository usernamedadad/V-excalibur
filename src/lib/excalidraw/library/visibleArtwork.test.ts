import { expect, it, vi } from 'vitest';
import { libraryInstanceSource, visibleLibraryArtwork } from './visibleArtwork';
import { measuredLibraryBounds } from './measuredBounds';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import { nativeLibraryBounds } from './candidates';

const source = [
  { id: 'guide', type: 'ellipse', x: -200, y: -200, width: 400, height: 400, opacity: 0 },
  { id: 'art', type: 'rectangle', x: 10, y: 20, width: 40, height: 60, strokeColor: '#1e1e1e', opacity: 100 },
  { id: 'caption', type: 'text', x: 5, y: 85, width: 50, height: 20, text: 'User', strokeColor: '#1e1e1e' },
];
it('uses the visible drawing and its caption, excluding hidden padding without changing the source', () => {
  const snapshot = structuredClone(source), measure = vi.fn((elements: readonly ExcalidrawElement[]) => elements.length ? [5, 20, 55, 105] as const : [0, 0, 0, 0] as const);
  expect(measuredLibraryBounds(source as unknown as ExcalidrawElement[], measure)).toEqual([5, 20, 55, 105]);
  expect(measure.mock.calls[0][0]).toEqual(source.slice(1));
  expect(nativeLibraryBounds(source)).toEqual({ width: 50, height: 85 });
  expect(libraryInstanceSource(source).map(e => e.id)).toEqual(['art', 'caption']);
  expect(source).toEqual(snapshot);
});
it('retains hidden binding targets but not unreferenced guides, and never revives deleted targets', () => {
  const linked = [...source, { id: 'line', type: 'line', x: 0, y: 0, width: 10, height: 10,
    startBinding: { elementId: 'guide' }, strokeColor: '#1e1e1e' }];
  expect(libraryInstanceSource(linked).map(e => e.id)).toContain('guide');
  expect(visibleLibraryArtwork(linked).map(e => e.id)).not.toContain('guide');
  const deleted = linked.map(e => e.id === 'guide' ? { ...e, isDeleted: true } : e);
  expect(libraryInstanceSource(deleted).map(e => e.id)).not.toContain('guide');
});
it('rejects empty visual content and keeps rotated or negative-path artwork for SDK measurement', () => {
  expect(() => measuredLibraryBounds(source.slice(0, 1) as unknown as ExcalidrawElement[], vi.fn())).toThrow('可见');
  expect(nativeLibraryBounds(source.slice(0, 1))).toBeNull();
  const rotated = { id: 'rotated', type: 'line', angle: .4, points: [[0, 0], [-40, -30]], x: 0, y: 0, width: 40, height: 30 };
  expect(visibleLibraryArtwork([rotated])).toEqual([rotated]);
});
