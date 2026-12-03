import { expect, it } from 'vitest';
import { fitNativeLayout } from './layoutConstraints';
import { skeletonSchema } from './protocol';
import type { SceneElement } from './design';
import { resolveConnection } from './connection';
import { separateRegionSideCards } from './regionSpacing';

const measure = (element: SceneElement) => [Number(element.x), Number(element.y), Number(element.x) + Number(element.width), Number(element.y) + Number(element.height)];
it('keeps a cross-layer peer card and its text outside the declared layer borders', () => {
  const bands = [50, 200, 350].map((y, i) => ({ id: `band-${i}`, type: 'rectangle', x: 100, y, width: 400, height: 100, children: [`node-${i}`] }));
  const nodes = bands.map((band, i) => ({ id: `node-${i}`, type: 'rectangle', x: 200, y: band.y + 20, width: 95, height: 50 }));
  const support = { id: 'support', type: 'rectangle', x: 60, y: 220, width: 100, height: 160, label: { text: '支持节点' } };
  const label = { id: 'support-label', type: 'text', containerId: 'support', x: 80, y: 260, width: 60, height: 20 };
  const edge = { id: 'edge', type: 'arrow', connection: { start: { id: 'support', side: 'right' }, end: { id: 'node-1', side: 'left' } } };
  const scene = [...bands, ...nodes, support, label];
  const declarations = [...bands, ...nodes, support, edge].map(e => skeletonSchema.parse(e));
  const result = separateRegionSideCards(scene, declarations, measure);
  const moved = result.find(e => e.id === support.id)!;
  expect(Number(moved.x) + Number(moved.width)).toBe(76);
  expect(result.find(e => e.id === label.id)?.x).toBe(Number(moved.x) + 20);
  expect(result.slice(0, 6)).toEqual(scene.slice(0, 6));
  expect(separateRegionSideCards(result, declarations, measure)).toEqual(result);
});

it('fits declared fragments around the full message span without moving any message', () => {
  const scene = [{ id: 'fragment', type: 'rectangle', x: 600, y: 100, width: 200, height: 200 },
    { id: 'message', type: 'arrow', x: 100, y: 160, width: 600, height: 0 },
    { id: 'label', type: 'text', x: 120, y: 120, width: 300, height: 24, containerId: 'message' },
    { id: 'other', type: 'rectangle', x: 0, y: 500, width: 50, height: 50 }];
  const changes = [skeletonSchema.parse({ ...scene[0], children: ['message'] })];
  const result = fitNativeLayout(scene, changes, measure);
  const frame = result[0];
  expect(Number(frame.x)).toBeLessThanOrEqual(80);
  expect(Number(frame.x) + Number(frame.width)).toBeGreaterThanOrEqual(720);
  expect(result.slice(1)).toEqual(scene.slice(1));
  expect(scene[0].x).toBe(600);
});
it('uses declared topology to expand a shared component and produce independent aligned ports', () => {
  const scene = [{ id: 'shared', type: 'rectangle', x: 240, y: 0, width: 120, height: 80 },
    ...[0, 250, 500].map((x, i) => ({ id: `peer-${i}`, type: 'rectangle', x, y: 200, width: 100, height: 80 }))];
  const edges = scene.slice(1).map(peer => skeletonSchema.parse({ id: `edge-${peer.id}`, type: 'arrow',
    connection: { start: { id: 'shared', side: 'bottom' }, end: { id: peer.id, side: 'top' } } }));
  const result = fitNativeLayout(scene, [skeletonSchema.parse({ ...scene[0], portLayout: 'row' }), ...edges], measure);
  expect(Number(result[0].width)).toBeGreaterThan(500);
  for (const edge of edges) {
    const path = resolveConnection(edge.id, edge.connection!, result);
    expect(path.points).toHaveLength(2);
    expect(path.points[0][0]).toBe(path.points[1][0]);
  }
  expect(result.slice(1)).toEqual(scene.slice(1));
});
it('leaves freeform subjects without declared constraints intact', () => {
  const scene = [{ id: 'art', type: 'ellipse', x: 0, y: 0, width: 100, height: 200 }];
  expect(fitNativeLayout(scene, [skeletonSchema.parse(scene[0])], measure)).toBe(scene);
});
it('does not expand a subject region into another layer to contain an outgoing edge', () => {
  const scene = [{ id: 'region', type: 'rectangle', x: 0, y: 0, width: 200, height: 140 },
    { id: 'a', type: 'rectangle', x: 40, y: 40, width: 80, height: 60 },
    { id: 'b', type: 'rectangle', x: 40, y: 300, width: 80, height: 60 },
    { id: 'link', type: 'arrow', x: 80, y: 100, width: 0, height: 200,
      startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' } }];
  const changes = [skeletonSchema.parse({ ...scene[0], children: ['a', 'link'] })];
  expect(fitNativeLayout(scene, changes, measure)[0]).toEqual(scene[0]);
});
it('does not expand a shared component through an unrelated neighboring subject', () => {
  const scene = [{ id: 'shared', type: 'rectangle', x: 100, y: 0, width: 100, height: 80 },
    { id: 'neighbor', type: 'rectangle', x: 250, y: 0, width: 100, height: 80 },
    { id: 'a', type: 'rectangle', x: 0, y: 200, width: 100, height: 80 },
    { id: 'b', type: 'rectangle', x: 400, y: 200, width: 100, height: 80 }];
  const changes = [skeletonSchema.parse({ ...scene[0], portLayout: 'row' }), ...['a', 'b'].map(id => skeletonSchema.parse({ id: `edge-${id}`, type: 'arrow',
    connection: { start: { id: 'shared', side: 'bottom' }, end: { id, side: 'top' } } }))];
  expect(fitNativeLayout(scene, changes, measure)[0]).toEqual(scene[0]);
});
