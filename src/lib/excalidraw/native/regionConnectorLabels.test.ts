import { expect, it } from 'vitest';
import { layoutRegionContentRows } from './regionContentRows';
import type { NativeSkeleton } from './protocol';
import type { SceneElement } from './design';

const bounds = (element: SceneElement) => [Number(element.x), Number(element.y),
  Number(element.x) + Number(element.width), Number(element.y) + Number(element.height)];
it('keeps measured node rows identical before and after SDK connector labels arrive', () => {
  const declarations: NativeSkeleton[] = [
    { id: 'scope', type: 'rectangle', x: 0, y: 0, width: 620, height: 300,
      children: ['a', 'b'], contentRows: [['a', 'b']] },
    { id: 'a', type: 'rectangle', x: 30, y: 180, width: 200, height: 70 },
    { id: 'b', type: 'rectangle', x: 350, y: 180, width: 200, height: 70 },
  ];
  const scene = declarations as SceneElement[];
  const arrow: SceneElement = { id: 'edge', type: 'arrow', x: 230, y: 215, width: 120, height: 0,
    points: [[0, 0], [120, 0]], startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' } };
  const label: SceneElement = { id: 'edge-label', type: 'text', containerId: 'edge',
    x: 250, y: 190, width: 80, height: 20, text: 'Relationship', fontSize: 16 };
  const before = layoutRegionContentRows(scene, declarations, bounds);
  const after = layoutRegionContentRows([...scene, arrow, label], declarations, bounds);
  expect(after.slice(0, 3)).toEqual(before);
  expect(after.at(-1)).toEqual(label);
  expect(after.at(-2)).toEqual(arrow);
});

it.each(['null', 'undefined'])('does not mistake an unbound business caption for a label of the arrow named %s', id => {
  const declarations: NativeSkeleton[] = [
    { id: 'scope', type: 'rectangle', x: 0, y: 0, width: 620, height: 300,
      children: ['a', 'b'], contentRows: [['a', 'b']] },
    { id: 'a', type: 'rectangle', x: 30, y: 180, width: 200, height: 70 },
    { id: 'b', type: 'rectangle', x: 350, y: 180, width: 200, height: 70 },
  ];
  for (const containerId of [null, undefined, 'missing', 'outside']) {
    const scene: SceneElement[] = [...declarations as SceneElement[],
      { id, type: 'arrow', x: 230, y: 215, width: 120, height: 0, points: [[0, 0], [120, 0]] },
      { id: 'business', type: 'text', x: 250, y: 190, width: 80, height: 20, text: 'Independent note', containerId },
      { id: 'outside', type: 'rectangle', x: 800, y: 0, width: 100, height: 100 }];
    expect(layoutRegionContentRows(scene, declarations, bounds).slice(0, 3)).toEqual(scene.slice(0, 3));
  }
});
