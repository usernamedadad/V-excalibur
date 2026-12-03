import { expect, it } from 'vitest';
import { coordinateArrowLabels } from './coordinateArrowLabels';
import { coordinateNativePorts } from './portRouting';
import { crossesBox, pathPoints } from './pathGeometry';
import type { SceneElement } from './design';

const nodes: SceneElement[] = [
  { id: 'a', type: 'rectangle', x: 100, y: 0, width: 200, height: 80 },
  { id: 'b', type: 'rectangle', x: 100, y: 180, width: 200, height: 80 },
];
const edge: SceneElement = { id: 'edge', type: 'arrow', x: 200, y: 81, points: [[0, 0], [0, 98]], width: 0, height: 98,
  startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' }, endArrowhead: 'arrow', strokeColor: '#d43' };
const label: SceneElement = { id: 'caption', type: 'text', containerId: 'edge', x: 140, y: 120, width: 120, height: 20,
  text: '构建计算节点', fontSize: 14, strokeColor: '#d43' };
const eligible = new Set(['edge']);
const crosses = (arrow: SceneElement, caption: SceneElement) => {
  const path = pathPoints(arrow)!;
  return path.slice(1).some((p, i) => crossesBox(path[i], p, { x: Number(caption.x), y: Number(caption.y),
    right: Number(caption.x) + Number(caption.width), bottom: Number(caption.y) + Number(caption.height) }));
};

it('puts a measured caption beside a straight connector while preserving its exact path, nodes and bindings', () => {
  const scene = [...nodes, edge, label], frozen = structuredClone(scene);
  const result = coordinateArrowLabels(scene, eligible), caption = result.find(e => e.id === 'caption')!;
  expect(crosses(edge, caption)).toBe(false);
  expect(caption).toMatchObject({ text: label.text, containerId: 'edge', strokeColor: '#d43', fontSize: 14 });
  expect(result.filter(e => e.id !== 'caption')).toEqual(scene.filter(e => e.id !== 'caption'));
  expect(scene).toEqual(frozen);
  expect(coordinateArrowLabels(result, eligible)).toEqual(result);
});

it('can simplify an eligible captioned detour to a straight facing connection without putting the caption back on it', () => {
  const detour = { ...edge, points: [[0, 0], [0, 20], [-50, 20], [-50, 70], [0, 70], [0, 98]] };
  const scene = coordinateArrowLabels([...nodes, detour, label], eligible);
  const result = coordinateNativePorts(scene, eligible, (_arrow, text) => ({ ...text, x: 140, y: 120 }));
  const routed = result.find(e => e.id === 'edge')!, caption = result.find(e => e.id === 'caption')!;
  expect(routed.points).toHaveLength(2);
  expect(crosses(routed, caption)).toBe(false);
  expect(routed.startBinding).toMatchObject({ elementId: 'a' });
  expect(routed.endBinding).toMatchObject({ elementId: 'b' });
  expect(result.filter(e => nodes.some(n => n.id === e.id))).toEqual(nodes);
});

it('does not move free text, authored channels outside eligibility, or squeeze a caption into occupied space', () => {
  const scene = [...nodes, edge, label];
  expect(coordinateArrowLabels(scene, new Set())).toBe(scene);
  const free = { ...label, containerId: null };
  expect(coordinateArrowLabels([...nodes, edge, free], eligible)).toEqual([...nodes, edge, free]);
  const blockers: SceneElement[] = [
    { id: 'left', type: 'rectangle', x: -10, y: 80, width: 200, height: 100 },
    { id: 'right', type: 'rectangle', x: 210, y: 80, width: 200, height: 100 },
  ];
  expect(coordinateArrowLabels([...scene, ...blockers], eligible)).toEqual([...scene, ...blockers]);
});
