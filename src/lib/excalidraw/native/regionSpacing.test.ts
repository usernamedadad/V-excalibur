import { expect, it } from 'vitest';
import { spaceConnectedRegions } from './regionSpacing';
import { skeletonSchema } from './protocol';
import type { SceneElement } from './design';

const measure = (e: SceneElement) => [Number(e.x), Number(e.y), Number(e.x) + Number(e.width), Number(e.y) + Number(e.height)];
const regions = [0, 140, 280].map((y, i) => ({ id: `r${i}`, type: 'rectangle', x: 0, y, width: 500, height: 140, children: [`text${i}`] }));
const labels = regions.map((r, i) => ({ id: `text${i}`, type: 'text', x: 30, y: r.y + 30, width: 100, height: 25, text: `第${i}组` }));
const links = [0, 1].map(i => skeletonSchema.parse({ id: `link${i}`, type: 'arrow', connection: { start: { id: `r${i}`, side: 'bottom' }, end: { id: `r${i + 1}`, side: 'top' } } }));
const changes = [...regions.map(r => skeletonSchema.parse(r)), ...links];

it('opens only short declared gaps and moves downstream contents with their regions, idempotently', () => {
  const source = [...regions, ...labels], before = structuredClone(source);
  const result = spaceConnectedRegions(source, changes, measure, '分区概览');
  const byId = new Map(result.map(e => [e.id, e]));
  expect(byId.get('r0')!.y).toBe(0); expect(byId.get('r1')!.y).toBe(172); expect(byId.get('r2')!.y).toBe(344);
  expect(byId.get('text1')!.y).toBe(202); expect(byId.get('text2')!.y).toBe(374);
  expect(spaceConnectedRegions(result, changes, measure, '分区概览')).toEqual(result);
  expect(source).toEqual(before); expect(result.map(e => e.id)).toEqual(source.map(e => e.id));
});
it('repairs a small measured region expansion, retaining library parts and avoiding upstream movement', () => {
  const source = [...regions, ...labels, { id: 'part', type: 'ellipse', x: 40, y: 180, width: 20, height: 20,
    customData: { autoFlowLibrary: { instanceId: 'text1' } } }];
  source[0] = { ...source[0], height: 156 };
  const result = spaceConnectedRegions(source, changes, measure, '分区概览');
  expect(Number(result[1].y) - Number(result[0].height)).toBe(32);
  expect(result.at(-1)!.y).toBe(228);
});
it('does not reflow formal diagrams, disconnected/free subjects or substantial overlaps', () => {
  const scene = [...regions, ...labels];
  expect(spaceConnectedRegions(scene, changes, measure, '审批流程图')).toBe(scene);
  expect(spaceConnectedRegions(scene, changes.filter(e => e.type !== 'arrow'), measure, '说明')).toBe(scene);
  const free = scene.slice(0, 2);
  expect(spaceConnectedRegions(free, changes.slice(0, 2), measure, '说明')).toBe(free);
  const overlap = [{ ...scene[0], height: 230 }, ...scene.slice(1)];
  expect(spaceConnectedRegions(overlap, [changes[0], changes[1], changes[2], links[0]], measure, '说明')).toBe(overlap);
});
