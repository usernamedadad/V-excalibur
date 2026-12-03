import { expect, it } from 'vitest';
import { overviewRegions, regionAdjacency } from './regionTopology';
import { type NativeSkeleton } from './protocol';

const panel = (id: string, x: number, y: number, width: number, height: number, children: string[] = []): NativeSkeleton =>
  ({ id, type: 'rectangle', x, y, width, height, children });
const split = [panel('north', 0, 0, 800, 140, ['n']), panel('center', 0, 200, 800, 140, ['hub']),
  panel('west', 0, 400, 390, 140, ['w']), panel('east', 410, 400, 390, 140, ['e'])];
const nodes = [panel('n', 40, 50, 100, 60), { ...panel('hub', 20, 230, 760, 60), portLayout: 'row' as const },
  panel('w', 40, 410, 100, 60), panel('e', 600, 410, 100, 60)];

it('recognizes a split bottom row as two regions without inventing an order between them', () => {
  const regions = overviewRegions([...split, ...nodes]);
  expect(regions.map(region => region.id)).toEqual(['north', 'center', 'west', 'east']);
  expect(regionAdjacency(regions[1], regions[3], regions)).toMatchObject({ start: 'bottom', end: 'top' });
  expect(regionAdjacency(regions[2], regions[3], regions)).toMatchObject({ start: 'right', end: 'left', gap: 20 });
  expect(regionAdjacency(regions[0], regions[3], regions)).toBeUndefined();
});
it('does not let a tall sidebar interrupt a vertical backbone or acquire the main nodes', () => {
  const input = [panel('a', 0, 0, 700, 140, ['a-node']), panel('b', 0, 200, 700, 140, ['b-node']),
    panel('c', 0, 400, 700, 140, ['c-node']), panel('sidebar', 750, 0, 240, 540, ['note'])];
  const regions = overviewRegions(input);
  expect(regions).toHaveLength(4);
  const a = regions.find(region => region.id === 'a')!, b = regions.find(region => region.id === 'b')!;
  expect(regionAdjacency(a, b, regions)).toMatchObject({ start: 'bottom', end: 'top' });

});
it('excludes a page wrapper and nested illustrated cards, independent of labels, translation and scale', () => {
  const input = [panel('page', -30, -30, 1050, 650), ...split, ...nodes,
    panel('illustration-card', 160, 30, 180, 90, ['icon'])];
  const regions = overviewRegions(input);
  expect(regions.map(region => region.id)).toEqual(['north', 'center', 'west', 'east']);
  const moved = input.map(element => ({ ...element, label: { text: 'unfamiliar domain' },
    x: element.x * 1.7 + 200, y: element.y * 1.7 - 100,
    width: element.width! * 1.7, height: element.height! * 1.7 }));
  expect(overviewRegions(moved).map(region => region.id)).toEqual(regions.map(region => region.id));
});
it('abstains for a two-row freeboard and protects exact relations even in a recognized mixed overview', () => {
  expect(overviewRegions(split.filter(region => region.id !== 'center'))).toEqual([]);

});
it('recognizes parallel panels without memberships when each visibly contains several subjects', () => {
  const input = [...split.map(region => ({ ...region, children: [] })), ...nodes,
    panel('w2', 200, 410, 100, 60), panel('e2', 450, 410, 100, 60)];
  expect(overviewRegions(input).map(region => region.id)).toEqual(['north', 'center', 'west', 'east']);
});
