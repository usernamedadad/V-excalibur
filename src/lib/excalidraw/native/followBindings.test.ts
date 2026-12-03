import { expect, it } from 'vitest';
import { changedGeometryIds, followBoundArrows } from './followBindings';
import type { SceneElement } from './design';

const a = { id: 'a', type: 'rectangle' as const, x: 0, y: 0, width: 100, height: 100 };
const b = { id: 'b', type: 'rectangle' as const, x: 400, y: 0, width: 100, height: 100 };
const edge = { id: 'edge', type: 'arrow', x: 100, y: 50, points: [[0, 0], [150, 30], [300, 0]],
  startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' } };
const base = new Map<string, SceneElement>([a, b, edge].map(element => [element.id, element]));

it('moves the contacted endpoint of an existing arrow and keeps its interior bends and source immutable', () => {
  const result = followBoundArrows(base, [{ ...b, x: 650 }]);
  expect(result).toEqual([{ id: 'edge', type: 'arrow', x: 100, y: 50, points: [[0, 0], [150, 30], [550, 0]], start: { id: 'a' }, end: { id: 'b' } }]);
  expect(edge.points).toEqual([[0, 0], [150, 30], [300, 0]]);
});
it('translates the whole path when both targets move together, preserving a sloped message', () => {
  const diagonal = { ...edge, points: [[0, 0], [150, 30], [300, 70]] };
  const scene = new Map<string, SceneElement>([a, b, diagonal].map(element => [element.id, element]));
  const [result] = followBoundArrows(scene, [{ ...a, x: 60, y: 80 }, { ...b, x: 460, y: 80 }]);
  expect(result).toMatchObject({ x: 160, y: 130, points: diagonal.points });
});
it('preserves the side and relative contact when resizing or rotating a target', () => {
  const [resized] = followBoundArrows(base, [{ ...b, width: 200, height: 200 }]);
  expect(resized.points?.at(-1)).toEqual([300, 50]);
  const [rotated] = followBoundArrows(base, [{ ...b, angle: Math.PI / 2 }]);
  expect(rotated.points?.at(-1)?.[0]).toBeCloseTo(350);
  expect(rotated.points?.at(-1)?.[1]).toBeCloseTo(-50);
});
it('does not override explicit model paths, unrelated/style edits, free endpoints or unsafe manual paths', () => {
  expect(followBoundArrows(base, [{ ...b, strokeColor: '#f00' }])).toEqual([]);
  expect(followBoundArrows(base, [{ ...b, x: 650 }, { id: 'edge', type: 'arrow', x: 0, y: 0, points: [[0, 0], [500, 0]] }])).toEqual([]);
  for (const fields of [{ angle: 0.5 }, { elbowed: true }, { startBinding: null, endBinding: null }]) {
    const scene = new Map<string, SceneElement>([a, b, { ...edge, ...fields }].map(element => [element.id, element]));
    expect(followBoundArrows(scene, [{ ...b, x: 650 }])).toEqual([]);
  }
});
it('includes derived arrow and label geometry in diagnostics without treating bookkeeping as movement', () => {
  const scene = [...base.values(), { id: 'label', type: 'text', x: 220, y: 30, width: 60, height: 20 }];
  const before = new Map<string, SceneElement>(scene.map(element => [element.id, element]));
  const after = scene.map(element => element.id === 'label' ? { ...element, x: 345 }
    : element.id === 'edge' ? { ...element, points: [[0, 0], [150, 30], [550, 0]] }
      : { ...element, versionNonce: 5 });
  expect(changedGeometryIds(before, after)).toEqual(['edge', 'label']);
});
