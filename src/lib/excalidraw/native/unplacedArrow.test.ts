import { expect, it } from 'vitest';
import { reconcileEndpoints } from './endpoints';
import { repairUnplacedArrow } from './unplacedArrow';
import type { NativeSkeleton } from './protocol';

const targets = new Map([
  ['from', { type: 'rectangle', x: 540, y: 540, width: 140, height: 60 }],
  ['to', { type: 'rectangle', x: 290, y: 680, width: 160, height: 60 }],
]);
const source: NativeSkeleton = { id: 'return', type: 'arrow', x: 0, y: 0,
  points: [[0, 0], [0, 110], [-70, 110]], start: { id: 'from' }, end: { id: 'to' },
  strokeColor: '#c62828', strokeStyle: 'dashed', startArrowhead: 'dot', endArrowhead: 'arrow' };
const world = (arrow: NativeSkeleton) => arrow.points!.map(([x, y]) => [x + arrow.x, y + arrow.y]);

it('recovers an unplaced elbow using its terminals and approach sides without changing identity or styles', () => {
  const before = structuredClone(source), result = reconcileEndpoints(source, targets, true);
  expect(result).toMatchObject({ id: source.id, start: source.start, end: source.end,
    strokeColor: source.strokeColor, strokeStyle: source.strokeStyle, startArrowhead: 'dot', endArrowhead: 'arrow' });
  expect(world(result)[0]).toEqual([610, 600]);
  expect(world(result).at(-1)).toEqual([450, 710]);
  expect(world(result).every(([x, y]) => x > 250 && y > 500)).toBe(true);
  expect(reconcileEndpoints(result, targets, true)).toBe(result);
  expect(source).toEqual(before);
});

it('does not reinterpret existing paths, free ends, diagonal art, or paths already near a terminal', () => {
  const untouched = reconcileEndpoints(source, targets);
  expect(world(untouched)[1]).toEqual([0, 110]);
  expect(repairUnplacedArrow({ ...source, end: null }, targets)).toBeUndefined();
  expect(repairUnplacedArrow({ ...source, type: 'line' }, targets)).toBeUndefined();
  expect(repairUnplacedArrow({ ...source, points: [[0, 0], [20, 30], [100, 30]] }, targets)).toBeUndefined();
  expect(repairUnplacedArrow({ ...source, x: 610, y: 600 }, targets)).toBeUndefined();
  expect(repairUnplacedArrow({ ...source, groupIds: ['illustration'] }, targets)).toBeUndefined();
  const nearOrigin = new Map(targets); nearOrigin.set('from', { type: 'rectangle', x: 0, y: 0, width: 40, height: 40 });
  expect(repairUnplacedArrow(source, nearOrigin)).toBeUndefined();
});

it.each([[-100, -250], [160, 190]])('keeps a return path on the authored approach side for %j', (dx, dy) => {
  const result = repairUnplacedArrow({ ...source, points: [[0, 0], [dx, 0], [dx, dy], [0, dy]] }, targets)!;
  expect(result).toBeDefined();
  expect(world(result).every(([x, y]) => x > 250 && y > 500)).toBe(true);
  const xs = world(result).map(([x]) => x);
  expect(dx < 0 ? Math.min(...xs) < 290 : Math.max(...xs) > 680).toBe(true);
});
