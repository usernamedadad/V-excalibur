import { expect, it } from 'vitest';
import { ownedPaintOrder } from './ownedPaintOrder';
import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
const shape = (id: string): NativeSkeleton => ({ id, type: 'rectangle', x: 0, y: 0, width: 100, height: 80 });
it('keeps nested backgrounds behind earlier emitted artwork including all library parts', () => {
  const card = { ...shape('card'), children: ['icon'] };
  const region = { ...shape('region'), children: ['card'] };
  const scene: SceneElement[] = [shape('icon'), { ...shape('part'), customData: { autoFlowLibrary: { instanceId: 'icon' } } }, card, region];
  const result = ownedPaintOrder(scene, [card, region]);
  expect(result.map(e => e.id)).toEqual(['region', 'card', 'icon', 'part']);
  expect(result.find(e => e.id === 'part')).toBe(scene[1]);
});
it('preserves unrelated progression shapes and unowned drawing order', () => {
  const scene = [shape('document'), shape('step'), shape('store')];
  expect(ownedPaintOrder(scene, scene)).toEqual(scene);
});
it('handles explicit artwork groups and malformed cycles without losing elements', () => {
  const art = { ...shape('art'), groupIds: ['drawing'] };
  const card = { ...shape('card'), children: ['drawing'] };
  expect(ownedPaintOrder([art, card], [card]).map(e => e.id)).toEqual(['card', 'art']);
  const cyclic = [{ ...shape('a'), children: ['b'] }, { ...shape('b'), children: ['a'] }];
  expect(new Set(ownedPaintOrder(cyclic, cyclic).map(e => e.id)).size).toBe(2);
});

it('keeps shared explicitly referenced lines visible through multiple owned message regions', () => {
  const line = (id: string): NativeSkeleton => ({ id, type: 'line', x: 100, y: 50, points: [[0, 0], [0, 400]] });
  const message = (id: string): NativeSkeleton => ({ id, type: 'arrow', x: 100, y: 200,
    points: [[0, 0], [200, 0]], start: { id: 'left' }, end: { id: 'right' } });
  const first = { ...shape('first'), children: ['success'], backgroundColor: '#ebfbee' };
  const second = { ...shape('second'), children: ['failure'], backgroundColor: '#fff5f5' };
  const scene = [shape('title'), line('left'), line('right'), first, message('success'), second, message('failure'), shape('overlay')];
  const result = ownedPaintOrder(scene, scene), ids = result.map(e => e.id);
  for (const background of ['first', 'second']) {
    for (const foreground of ['left', 'right', 'success', 'failure']) expect(ids.indexOf(background)).toBeLessThan(ids.indexOf(foreground));
  }
  expect(ids[0]).toBe('title'); expect(ids.at(-1)).toBe('overlay');
  expect(result).toHaveLength(scene.length);
  for (const original of scene) expect(result.find(e => e.id === original.id)).toBe(original);
});
