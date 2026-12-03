import { expect, it } from 'vitest';
import { inferredSharedPorts } from './inferredSharedPorts';
import type { NativeSkeleton } from './protocol';
import { fitSharedPortLayout } from './layoutConstraints';

const rect = (id: string, x: number, y: number, width: number, height: number): NativeSkeleton =>
  ({ id, type: 'rectangle', x, y, width, height });
const shared: NativeSkeleton = { ...rect('shared', 300, 230, 400, 80), children: ['title'] };
const title: NativeSkeleton = { id: 'title', type: 'text', x: 440, y: 250, text: '共享入口' };
const peers = [0, 1, 2].map(i => rect(`peer-${i}`, i * 400 + 30, 60, 120, 80));
const edges: NativeSkeleton[] = peers.map(peer => ({ id: `link-${peer.id}`, type: 'arrow', x: 0, y: 0,
  connection: { start: { id: peer.id, side: 'bottom' }, end: { id: shared.id, side: 'top' } } }));

it('uses an existing wide functional component and aligned fan without inventing any relationship', () => {
  const scene = [shared, title, ...peers, ...edges], before = structuredClone(scene);
  expect(inferredSharedPorts(shared, scene)).toBe('row');
  expect(scene).toEqual(before);
});

it('reserves a measured span before overview aggregation when the model omitted the optional layout hint', () => {
  const regions = [rect('one', 0, 0, 1100, 160), rect('two', 0, 210, 1100, 130), rect('three', 0, 410, 1100, 160)];
  const input = [...regions, shared, title, ...peers, ...edges];
  const measure = (e: Record<string, unknown>) => [Number(e.x), Number(e.y), Number(e.x) + Number(e.width), Number(e.y) + Number(e.height)];
  const fitted = fitSharedPortLayout(input, input, measure);
  const box = fitted.find(e => e.id === shared.id)!;
  expect(Number(box.x)).toBeLessThanOrEqual(66);
  expect(Number(box.x) + Number(box.width)).toBeGreaterThanOrEqual(914);
  expect(fitSharedPortLayout(fitted, input, measure)).toEqual(fitted);

});

it('does not infer a shared bar for a region, compact card, staggered peers, two edges or declared corridors', () => {
  expect(inferredSharedPorts({ ...shared, children: peers.map(peer => peer.id) }, [shared, title, ...peers, ...edges])).toBeUndefined();
  expect(inferredSharedPorts({ ...shared, width: 100 }, [shared, title, ...peers, ...edges])).toBeUndefined();
  expect(inferredSharedPorts(shared, [shared, title, ...peers, ...edges.slice(0, 2)])).toBeUndefined();
  expect(inferredSharedPorts(shared, [shared, title, ...peers.map((p, i) => ({ ...p, y: 60 + i * 150 })), ...edges])).toBeUndefined();
  const corridors = edges.map(edge => ({ ...edge, connection: { ...edge.connection!, channels: [{ axis: 'x' as const, side: 'max' as const, of: 'scene' as const, gap: 32 }] } }));
  expect(inferredSharedPorts(shared, [shared, title, ...peers, ...corridors])).toBeUndefined();
});
