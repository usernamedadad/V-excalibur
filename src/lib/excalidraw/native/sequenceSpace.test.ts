import { expect, it } from 'vitest';
import { coordinateSequenceSpace } from './sequenceSpace';
import type { SceneElement } from './design';
const scene: SceneElement[] = [
  ...[100, 300].map(x => ({ id: `header${x}`, type: 'rectangle', x: x - 50, y: 0, width: 100, height: 40 })),
  ...[100, 300].map(x => ({ id: `life${x}`, type: 'line', x, y: 40, height: 160, strokeStyle: 'dashed', points: [[0, 0], [0, 160]] })),
  { id: 'message', type: 'arrow', x: 100, y: 250, points: [[0, 0], [200, 0]] },
  { id: 'fragment', type: 'rectangle', x: 70, y: 150, width: 260, height: 160, strokeStyle: 'dashed', backgroundColor: '#eee' },
];
it('puts branch backgrounds behind messages and extends life without moving message rows', () => {
  const result = coordinateSequenceSpace(scene, '下单时序图');
  expect(result.elements[0].id).toBe('fragment');
  expect(result.elements.find(element => element.id === 'life100')?.points).toEqual([[0, 0], [0, 242]]);
  expect(result.elements.find(element => element.id === 'message')).toMatchObject(scene[4]);
  expect(result.messageIds.has('message')).toBe(true);
  expect(scene[2].height).toBe(160);
});
it('does not rearrange general illustrations or infer a sequence from a title alone', () => {
  expect(coordinateSequenceSpace(scene, '系统架构').elements).toBe(scene);
  const missing = scene.filter(element => element.id !== 'header300');
  expect(coordinateSequenceSpace(missing, '时序图').elements).toBe(missing);
});
