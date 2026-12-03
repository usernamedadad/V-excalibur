import { expect, it } from 'vitest';
import type { SceneElement } from './design';
import { coordinateNativePorts } from './portRouting';
import { connectorConflicts } from './connectorConflicts';
import { sceneObstacles, unrelatedObstacles, endpointIds } from './pathObstacles';
import { length, pathHits, pathPoints } from './pathGeometry';

const node = (id: string, x: number, y: number, width: number, height: number): SceneElement => ({
  id, type: 'rectangle', x, y, width, height, boundElements: [{ id: `${id}-text`, type: 'text' }],
});
const edge = (id: string, start: string, end: string, points: number[][]): SceneElement => ({
  id, type: 'arrow', x: 0, y: 0, points, startBinding: { elementId: start, focus: 0, gap: 1 },
  endBinding: { elementId: end, focus: 0, gap: 1 }, startArrowhead: 'arrow', endArrowhead: 'arrow',
  strokeStyle: 'dashed', strokeColor: '#123456', seed: 42,
});
const totalConflicts = (scene: SceneElement[]) => scene.filter(e => e.type === 'arrow')
  .reduce((n, e) => n + connectorConflicts(e, scene).reduce((m, c) => m + c.cost, 0), 0) / 2;
const ids = new Set(['a', 'b', 'c']);
it('prioritises clearing an unrelated node over retaining an obstructed route to avoid a line crossing',()=>{
 const scene=[node('top',0,0,100,60),node('bottom',0,200,100,60),node('blocker',-80,70,80,80),
  node('left',-70,120,40,20),node('right',120,120,40,20),
  edge('link','top','bottom',[[0,30],[-40,30],[-40,230],[0,230]]),
  edge('cross','left','right',[[-29,130],[119,130]])];
 const result=coordinateNativePorts(scene,new Set(['link']));
 const next=result.find(e=>e.id==='link')!,points=pathPoints(next)!;
 expect(unrelatedObstacles(next,sceneObstacles(result)).some(o=>pathHits(points,o))).toBe(false);
 expect(endpointIds(next)).toEqual(['top','bottom']);
 expect(result.filter(e=>e.type!=='arrow')).toEqual(scene.filter(e=>e.type!=='arrow'));
});
function fan(): SceneElement[] {
  return [node('shared', 0, 0, 600, 80), ...[0, 200, 400].map((x, i) => node(`n${i}`, x, 180, 120, 80)),
    ...['a', 'b', 'c'].map((id, i) => edge(id, 'shared', `n${i}`, [[300, 81], [300, 165], [60 + i * 200, 165], [60 + i * 200, 179]]))];
}

it('coordinates labelled fan-out as a network without changing relationships or node positions',()=>{
 const scene=fan();
 for(const id of ids)scene.push({id:`${id}-label`,type:'text',text:'调用',containerId:id,x:280,y:110,width:32,height:16});
 const layout=(arrow:SceneElement,label:SceneElement)=>{const path=pathPoints(arrow)!;return {...label,x:path[0][0]+8,y:110};};
 const result=coordinateNativePorts(scene,ids,layout);
 expect(totalConflicts(result)).toBeLessThan(totalConflicts(scene));
 expect(result.filter(e=>e.type==='rectangle')).toEqual(scene.filter(e=>e.type==='rectangle'));
 for(const id of ids)expect(endpointIds(result.find(e=>e.id===id)!)).toEqual(endpointIds(scene.find(e=>e.id===id)!));
 expect(result.filter(e=>e.type==='text').map(e=>e.text)).toEqual(['调用','调用','调用']);
});

it.each([false, true].flatMap(transpose => [.7, 1, 2].flatMap(scale => [-1200, 0, 900].map(offset => ({ transpose, scale, offset })))))
('separates shared ports and shortens a fan at $scale scale, $offset translation, transpose=$transpose', ({ transpose, scale, offset }) => {
  const scene = fan().map(e => {
    const point = ([x, y]: number[]) => (transpose ? [y, x] : [x, y]).map(n => n * scale + offset);
    const [x, y] = point([Number(e.x), Number(e.y)]);
    return { ...e, x, y, width: Number(transpose ? e.height : e.width) * scale,
      height: Number(transpose ? e.width : e.height) * scale,
      ...(e.points ? { x: 0, y: 0, points: (e.points as number[][]).map(point) } : {}) };
  });
  const before = structuredClone(scene), result = coordinateNativePorts(scene, ids);
  expect(totalConflicts(result)).toBe(0);
  expect(totalConflicts(scene)).toBeGreaterThan(0);
  expect(result.filter(e => e.type !== 'arrow')).toEqual(scene.filter(e => e.type !== 'arrow'));
  for (const id of ids) {
    const old = scene.find(e => e.id === id)!, next = result.find(e => e.id === id)!;
    expect(endpointIds(next)).toEqual(endpointIds(old));
    expect(next).toMatchObject({ strokeStyle: 'dashed', strokeColor: '#123456', seed: 42, startArrowhead: 'arrow', endArrowhead: 'arrow' });
    expect(pathPoints(next)).toHaveLength(2);
    expect(length(pathPoints(next)!)).toBeLessThan(length(pathPoints(old)!));
    expect(unrelatedObstacles(next, sceneObstacles(result)).some(o => pathHits(pathPoints(next)!, o))).toBe(false);
  }
  expect(scene).toEqual(before);
  expect(coordinateNativePorts(result, ids)).toEqual(result);
  expect(coordinateNativePorts([...scene].reverse(), ids).reverse()).toEqual(result);
});

it('uses the actual facing overlap instead of forcing the centre of a larger subject', () => {
  const scene = [node('a', 300, 0, 140, 100), node('b', 0, 220, 360, 80),
    edge('link', 'a', 'b', [[370, 101], [370, 205], [180, 205], [180, 219]])];
  const result = coordinateNativePorts(scene, new Set(['link'])), next = result.at(-1)!;
  expect(pathPoints(next)).toHaveLength(2);
  expect(pathPoints(next)![0][0]).toBeGreaterThan(315);
  expect(pathPoints(next)![0][0]).toBeLessThan(345);
});

it('spreads narrow shared ports in peer order without creating new crossing pairs', () => {
  const scene = fan().map(e => e.id === 'shared' ? { ...e, x: 180, width: 140 } : e);
  const result = coordinateNativePorts(scene, ids);
  expect(totalConflicts(result)).toBeLessThan(totalConflicts(scene));
  const startCoordinates = ['a', 'b', 'c'].map(id => pathPoints(result.find(e => e.id === id)!)![0][0]);
  expect(startCoordinates[0]).toBeLessThan(startCoordinates[1]);
  expect(startCoordinates[1]).toBeLessThan(startCoordinates[2]);
  expect(coordinateNativePorts(result, ids)).toEqual(result);
});

it('retains blocked projections, parallel relationships, loops, unsupported shapes and manual arrows', () => {
  const scene = [node('a', 0, 0, 100, 80), node('b', 0, 220, 100, 80), node('block', -20, 100, 140, 80),
    edge('link', 'a', 'b', [[101, 40], [150, 40], [150, 260], [101, 260]])];
  expect(coordinateNativePorts(scene, new Set(['link']))).toEqual(scene);
  expect(coordinateNativePorts(fan(), new Set())).toEqual(fan());
  const parallel = [...scene.filter(e => e.id !== 'block'), { ...scene.at(-1)!, id: 'parallel' }];
  expect(coordinateNativePorts(parallel, new Set(['link', 'parallel']))).toEqual(parallel);
  for (const patch of [{ roundness: { type: 2 } }, { angle: .3 }, { elbowed: true }, { frameId: 'frame' }, { endBinding: null }]) {
    const input = fan().map(e => ids.has(e.id) ? { ...e, ...patch } : e);
    expect(coordinateNativePorts(input, ids)).toEqual(input);
  }
});

it('moves a measured label only if it fits and retains text/style; otherwise leaves the arrow intact', () => {
  const scene = [node('a', 0, 0, 200, 80), node('b', 0, 220, 200, 80),
    edge('link', 'a', 'b', [[201, 40], [250, 40], [250, 260], [201, 260]]),
    { id: 'label', type: 'text', containerId: 'link', x: 200, y: 135, width: 50, height: 20, text: '原标签', strokeColor: '#333' }];
  const eligible = new Set(['link']);
  expect(coordinateNativePorts(scene, eligible)).toEqual(scene);
  const result = coordinateNativePorts(scene, eligible, (_a, l) => ({ ...l, x: 110, y: 140 }));
  expect(result.find(e => e.id === 'link')!.points).not.toEqual(scene[2].points);
  expect(result.find(e => e.id === 'label')).toMatchObject({ text: '原标签', strokeColor: '#333' });
  expect(coordinateNativePorts(scene, eligible, () => undefined)).toEqual(scene);
});
