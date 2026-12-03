import { expect, it } from 'vitest';
import type { SceneElement } from './design';
import { routeNativeArrows } from './localRouting';
import { pathHits, pathPoints } from './pathGeometry';
import { sceneObstacles, unrelatedObstacles } from './pathObstacles';

const node = (id: string, x: number, y: number, width: number, height: number, type = 'rectangle'): SceneElement =>
  ({ id, type, x, y, width, height, boundElements: [{ id: `${id}-text`, type: 'text' }] });
const edge = (id: string, source: string, target: string, x: number, y: number, points: number[][]): SceneElement => ({
  id, type: 'arrow', x, y, points, width: 390, height: 350, strokeStyle: 'dashed', strokeColor: '#c92a2a',
  startBinding: { elementId: source, focus: 0, gap: 1 }, endBinding: { elementId: target, focus: 0, gap: 1 },
  boundElements: [{ id: `${id}-label`, type: 'text' }], endArrowhead: 'arrow', seed: 7,
});
const label = (id: string, x: number, y: number): SceneElement => ({ id: `${id}-label`, type: 'text', containerId: id,
  x, y, width: 60, height: 32, text: '补充后\n重新检查', fontSize: 13, strokeColor: '#c92a2a' });
const layout = (_arrow: SceneElement, text: SceneElement) => ({ ...text });

it('repairs the real diagonal and vertical return pattern without moving subjects or changing relationships', () => {
  const scene = [node('start', 330, 90, 200, 60), node('admin', 330, 190, 200, 60),
    node('decision', 330, 290, 200, 110, 'diamond'), node('supplement', 630, 290, 180, 70),
    node('budget', 330, 450, 200, 60), node('confirm', 330, 730, 200, 60),
    node('venue', 330, 830, 200, 120, 'diamond'), node('adjust', 60, 855, 180, 70), node('approve', 330, 1010, 200, 60),
    node('portrait', 550, 90, 60, 90),
    edge('resubmit', 'supplement', 'start', 720, 360, [[0, 0], [0, 140], [-390, 140], [-299, -209]]), label('resubmit', 490, 484),
    edge('retry', 'adjust', 'confirm', 150, 925, [[0, 0], [0, 155], [280, 155], [280, -134]]), label('retry', 264, 1064)];
  const eligible = new Set(['resubmit', 'retry']), before = structuredClone(scene);
  const result = routeNativeArrows(scene, eligible, layout, { flexiblePorts: eligible });
  for (const id of eligible) {
    const original = scene.find(e => e.id === id)!, next = result.find(e => e.id === id)!;
    expect(next.points).not.toEqual(original.points);
    expect(unrelatedObstacles(next, sceneObstacles(result)).some(obstacle => pathHits(pathPoints(next)!, obstacle))).toBe(false);
    expect(next.startBinding).toMatchObject({ elementId: (original.startBinding as { elementId: string }).elementId, focus: 0, gap: 1 });
    expect(next.endBinding).toMatchObject({ elementId: (original.endBinding as { elementId: string }).elementId, focus: 0, gap: 1 });
    expect(next.strokeStyle).toBe('dashed'); expect(next.strokeColor).toBe('#c92a2a'); expect(next.seed).toBe(7);
  }
  expect(result.filter(e => !eligible.has(e.id) && !e.containerId)).toEqual(scene.filter(e => !eligible.has(e.id) && !e.containerId));
  expect(scene).toEqual(before);
  expect(routeNativeArrows(result, eligible, layout, { flexiblePorts: eligible })).toEqual(result);
});

it('does not reselect ports without authorization or touch already clear returns', () => {
  const scene = [node('a', 0, 200, 100, 60), node('b', 0, 0, 100, 60),
    edge('edge', 'a', 'b', 101, 230, [[0, 0], [40, 0], [40, -200], [0, -200]])];
  const eligible = new Set(['edge']);
  expect(routeNativeArrows(scene, eligible, undefined, { flexiblePorts: eligible })).toEqual(scene);
});
it('changes the receiving port when an intact library illustration blocks the original approach', () => {
  const icon: SceneElement = { ...node('avatar', 550, 555, 60, 100), customData: { autoFlowLibrary: { instanceId: 'avatar' } } };
  const scene = [node('decision', 325, 550, 210, 140, 'diamond'), node('finance', 630, 565, 180, 70), icon,
    edge('approval', 'decision', 'finance', 535, 620, [[0, 0], [94, -20]]), label('approval', 570, 603)];
  const result = routeNativeArrows(scene, new Set(['approval']), layout, { flexiblePorts: new Set(['approval']) });
  const next = result.find(e => e.id === 'approval')!;
  expect(next.points).not.toEqual(scene[3].points);
  expect(unrelatedObstacles(next, sceneObstacles(result)).some(obstacle => pathHits(pathPoints(next)!, obstacle))).toBe(false);
  expect(result.filter(e => e.type !== 'arrow' && !e.containerId)).toEqual(scene.filter(e => e.type !== 'arrow' && !e.containerId));
});
it('routes within a titled region while keeping the heading and ordinary cards as obstacles', () => {
  const a = node('a', 50, 100, 100, 80), b = node('b', 430, 100, 100, 80), block = node('block', 230, 100, 100, 80);
  const background = node('region', 0, 0, 600, 350);
  const heading = { id: 'region-text', type: 'text', containerId: 'region', x: 10, y: 10, width: 160, height: 24,
    text: '示意分区', verticalAlign: 'top' } as SceneElement;
  const scene = [background, heading, a, b, block, edge('link', 'a', 'b', 151, 140, [[0, 0], [278, 0]])];
  const obstacles = sceneObstacles(scene);
  expect(obstacles.some(item => item.id === 'region')).toBe(false);
  expect(obstacles.some(item => item.id === 'region-text')).toBe(true);
  expect(obstacles.some(item => item.id === 'block')).toBe(true);
  const result = routeNativeArrows(scene, new Set(['link']));
  expect(result.find(e => e.id === 'link')!.points).not.toEqual(scene.at(-1)!.points);
  expect(result.filter(e => e.type !== 'arrow')).toEqual(scene.filter(e => e.type !== 'arrow'));
});
