import { expect, it, vi } from 'vitest';
vi.mock('./aiService', () => ({ callLLMText: vi.fn() }));
import { materialRedrawPatch } from './nativeMaterialRedraw';
import type { NativeSkeleton } from '@/lib/excalidraw/native/protocol';
const instance: NativeSkeleton = { id: 'icon', type: 'library', libraryItemId: 'old', x: 200, y: 100, width: 80, height: 60, strokeColor: '#456789', groupIds: ['subject'] };
const drawing = { elements: [
  { id: 'a', type: 'rectangle', x: 10, y: 10, width: 80, height: 60 },
  { id: 'b', type: 'line', x: 10, y: 75, points: [[0, 0], [80, 0]] },
] };
it('retains the endpoint ID, bounds and subject grouping while confining new strokes', () => {
  const patch = materialRedrawPatch(instance, drawing);
  expect(patch[0]).toMatchObject({ id: 'icon', type: 'rectangle', x: 200, y: 100, width: 80, height: 60 });
  expect(patch[0].children).toBeUndefined(); // Endpoint anchors must not expand as regions.
  expect(patch[1]).toMatchObject({ x: 208, y: 106, width: 64, height: 36, strokeColor: '#456789' });
  expect(patch[2].points).toEqual([[0, 0], [64, 0]]);
  expect(patch.every(e => e.groupIds?.includes('subject'))).toBe(true);
  expect(patch.some(e => e.type === 'library')).toBe(false);
});
it('rejects changes outside the icon boundary or protocol instead of modifying the surrounding scene', () => {
  expect(() => materialRedrawPatch(instance, { elements: [drawing.elements[0], { ...drawing.elements[1], points: [[0, 0], [10001, 0]] }] })).toThrow('范围');
  expect(() => materialRedrawPatch(instance, { elements: [drawing.elements[0], { id: 'label', type: 'text', x: 0, y: 0, text: '代替图案' }] })).toThrow('笔画');
});
it('fits a bounded local drawing as a whole without clipping strokes and accepts harmless color aliases', () => {
  const patch = materialRedrawPatch(instance, { elements: [
    { id: 'a', type: 'rectangle', x: 10, y: 10, width: 80, height: 60, fill: '#ffffff', stroke: '#456789' },
    { id: 'b', type: 'line', x: 10, y: 75, points: [[0, 0], [110, 0]] },
  ] });
  const line = patch[2], end = line.points![1];
  expect(line.x + end[0]).toBeLessThanOrEqual(instance.x + Number(instance.width));
  expect(patch[1].backgroundColor).toBe('#ffffff');
});
