import { describe, expect, it } from 'vitest';
import { routeNativeArrows, separateDraftBranches } from './localRouting';
import { sceneObstacles, unrelatedObstacles } from './pathObstacles';
import { pathHits, pathPoints } from './pathGeometry';
import { inspectNativeReadability } from './inspection';
import type { SceneElement } from './design';

const node = (id: string, x: number, y: number, width = 80, height = 60): SceneElement =>
  ({ id, type: 'rectangle', x, y, width, height, boundElements: [{ type: 'text', id: `${id}-text` }] });
const arrow = (): SceneElement => ({ id: 'edge', type: 'arrow', x: 80, y: 30, points: [[0, 0], [320, 0]],
  width: 320, height: 0, startBinding: { elementId: 'a', focus: 0, gap: 1 }, endBinding: { elementId: 'b', focus: 0, gap: 1 },
  endArrowhead: 'arrow', strokeStyle: 'dashed', strokeColor: '#333', seed: 7 });
const endpoints = () => [node('a', 0, 0), node('b', 400, 0)];
const route = (scene: SceneElement[]) => routeNativeArrows(scene, new Set(['edge']));
const getEdge = (scene: SceneElement[]) => scene.find(element => element.id === 'edge')!;

describe('bounded native connector routing', () => {
  it.each(['rectangle', 'text', 'ellipse', 'diamond', 'image'])('avoids a measured %s while preserving endpoints, style and every node', type => {
    const obstacle = { ...node('obstacle', 180, -20, 100, 100), type, text: '说明' };
    const scene = [...endpoints(), obstacle, arrow()], before = structuredClone(scene);
    const output = route(scene), edge = getEdge(output);
    expect(edge.points).not.toEqual(arrow().points);
    expect(pathPoints(edge)?.[0]).toEqual([80, 30]);
    expect(pathPoints(edge)?.at(-1)).toEqual([400, 30]);
    expect(output.filter(element => element.id !== 'edge')).toEqual(scene.filter(element => element.id !== 'edge'));
    expect({ ...edge, points: undefined, height: undefined }).toEqual({ ...arrow(), points: undefined, height: undefined });
    expect(unrelatedObstacles(edge, sceneObstacles(output)).some(box => pathHits(pathPoints(edge)!, box))).toBe(false);
    expect(scene).toEqual(before);
    expect(route(scene)).toEqual(output);
    expect(route(output)).toEqual(output);
  });

  it('leaves a clear diagonal and plain line crossings byte-for-byte unchanged', () => {
    const edge = { ...arrow(), points: [[0, 0], [320, 120]] };
    const scene = [node('a', 0, 0), node('b', 400, 120), edge,
      { id: 'crossing', type: 'line', x: 200, y: -100, points: [[0, 0], [0, 400]] }];
    expect(route(scene)).toEqual(scene);
    expect(inspectNativeReadability(scene)).toEqual([]);
  });

  it('routes an unbound arrow past an intervening card when both visual endpoints are unique', () => {
    const free: SceneElement = { ...arrow(), startBinding: null, endBinding: null };
    const scene = [...endpoints(), node('middle', 180, -20, 100, 100), free];
    const output = route(scene), edge = getEdge(output);
    expect(edge.points).not.toEqual(free.points);
    expect(pathPoints(edge)?.[0]).toEqual([80, 30]);
    expect(pathPoints(edge)?.at(-1)).toEqual([400, 30]);
    expect(edge.startBinding).toBeNull();
    expect(edge.endBinding).toBeNull();
    expect(output.filter(element => element.id !== 'edge')).toEqual(scene.filter(element => element.id !== 'edge'));
    expect(unrelatedObstacles(edge, sceneObstacles(output)).filter(box => box.id === 'middle')
      .some(box => pathHits(pathPoints(edge)!, box))).toBe(false);
  });

  it('preserves free arrows when a terminal is ambiguous or not near a node outline', () => {
    const free = { ...arrow(), startBinding: null, endBinding: null };
    const scene = [...endpoints(), node('middle', 180, -20, 100, 100), free];
    expect(route([...scene, node('same-terminal', 80, 0, 80, 60)])).toEqual([...scene, node('same-terminal', 80, 0, 80, 60)]);
    const interior = scene.map(element => element.id === 'edge' ? { ...free, x: 50, points: [[0, 0], [350, 0]] } : element);
    expect(route(interior)).toEqual(interior);
    const curvedEndpoint = scene.map(element => element.id === 'a' ? { ...element, type: 'ellipse' } : element);
    expect(route(curvedEndpoint)).toEqual(curvedEndpoint);
  });

  it('preserves a TCP message bound to lifelines, free decorations, curved paths and unselected existing arrows', () => {
    const scene = [...endpoints(), node('block', 180, -20, 100, 100), arrow()];
    for (const change of [{ endBinding: null }, { roundness: { type: 2 } }, { angle: 1 }, { elbowed: true }, { frameId: 'frame' }]) {
      const input = scene.map(element => element.id === 'edge' ? { ...element, ...change } : element);
      expect(route(input)).toEqual(input);
    }
    const tcp = scene.map(element => element.id === 'a' || element.id === 'b' ? { ...element, type: 'line' } : element);
    expect(route(tcp)).toEqual(tcp);
    expect(routeNativeArrows(scene, new Set())).toBe(scene);
  });

  it('keeps owned labels and explicit bends when no obstacle exists', () => {
    const scene = [...endpoints(), { ...arrow(), points: [[0, 0], [50, 0], [50, 100], [300, 100], [320, 0]] }];
    expect(route(scene)).toEqual(scene);
    const labeled = [...endpoints(), node('block', 180, -20, 100, 100), arrow(),
      { id: 'label', type: 'text', containerId: 'edge', x: 210, y: 10, width: 60, height: 30, text: '请求' }];
    expect(route(labeled)).toEqual(labeled);
  });

  it('retains the original when avoiding a wall would require an excessive detour', () => {
    const scene = [...endpoints(), node('wall', 180, -2000, 100, 4000), arrow()];
    expect(route(scene)).toEqual(scene);
    expect(inspectNativeReadability(scene)).toContainEqual({ kind: 'line-over-node', elementIds: ['edge', 'wall'] });
  });

  it('routes an explicitly bound labeled arrow only when its measured label fits, preserving nodes and relations',()=>{
    const label:SceneElement={id:'edge-label',type:'text',containerId:'edge',x:200,y:20,width:60,height:20,text:'请求',strokeColor:'#333'};
    const scene=[...endpoints(),node('block',180,-20,100,100),arrow(),label],before=structuredClone(scene);
    const layout=(_edge:SceneElement,text:SceneElement)=>({...text,x:200,y:-70});
    const output=routeNativeArrows(scene,new Set(['edge']),layout),edge=getEdge(output);
    expect(edge.points).not.toEqual(arrow().points);
    expect(pathPoints(edge)?.[0]).toEqual([80,30]);expect(pathPoints(edge)?.at(-1)).toEqual([400,30]);
    expect(edge.startBinding).toEqual(arrow().startBinding);expect(edge.endBinding).toEqual(arrow().endBinding);
    expect(output.find(element=>element.id===label.id)).toEqual({...label,y:-70});
    expect(output.filter(element=>element.id!=='edge'&&element.id!==label.id)).toEqual(scene.filter(element=>element.id!=='edge'&&element.id!==label.id));
    expect(scene).toEqual(before);expect(routeNativeArrows(output,new Set(['edge']),layout)).toEqual(output);
  });

  it('keeps the original labeled route when official placement fails or overlaps another measured object',()=>{
    const label:SceneElement={id:'edge-label',type:'text',containerId:'edge',x:200,y:20,width:60,height:20,text:'请求'};
    const scene=[...endpoints(),node('block',180,-20,100,100),arrow(),label];
    expect(routeNativeArrows(scene,new Set(['edge']),()=>undefined)).toEqual(scene);
    expect(routeNativeArrows(scene,new Set(['edge']),(_edge,text)=>({...text,x:210,y:0}))).toEqual(scene);
    const free=scene.map(element=>element.id==='edge'?{...element,startBinding:null,endBinding:null}:element);
    expect(routeNativeArrows(free,new Set(['edge']),(_edge,text)=>({...text,x:200,y:-70}))).toEqual(free);
  });

  it('treats full library bounds as one obstacle, without hitting endpoint icon internals', () => {
    const anchor = { ...node('icon', 180, -20, 100, 100), customData: { autoFlowLibrary: { instanceId: 'icon' } } };
    const part = { id: 'icon__part_0', type: 'text', x: 200, y: 0, width: 70, height: 30, text: 'Icon',
      customData: { autoFlowLibrary: { instanceId: 'icon' } } };
    const internal = { ...part, id: 'icon__part_1', type: 'line', points: [[0, 0], [40, 40]] };
    const scene = [...endpoints(), anchor, part, internal, arrow()];
    expect(sceneObstacles(scene).filter(box => box.id.startsWith('icon')).map(box => box.id)).toEqual(['icon']);
    expect(getEdge(route(scene)).points).not.toEqual(arrow().points);
    expect(inspectNativeReadability([anchor, part, internal])).toEqual([]);
    const endpointScene = [endpoints()[0], { ...anchor, id: 'b', x: 400, y: 0,
      customData: { autoFlowLibrary: { instanceId: 'b' } } }, { ...part, x: 400,
      customData: { autoFlowLibrary: { instanceId: 'b' } } }, arrow()];
    expect(route(endpointScene)).toEqual(endpointScene);
  });

  it('ignores region backgrounds, endpoint labels, invisible content, and grazing an ellipse corner', () => {
    const scene = [...endpoints(), arrow(), { id: 'background', type: 'rectangle', x: -50, y: -100, width: 600, height: 300 },
      { id: 'hidden', type: 'text', x: 200, y: 0, width: 80, height: 60, text: '隐藏', opacity: 0 },
      { id: 'a-text', type: 'text', x: 0, y: 0, width: 80, height: 60, text: '起点', containerId: 'a' }];
    expect(route(scene)).toEqual(scene);
    expect(inspectNativeReadability(scene)).toEqual([]);
    const ellipse = { ...node('ellipse', 180, 25, 100, 100), type: 'ellipse' };
    const corner = [endpoints()[0], node('b', 400, -10), { ...arrow(), points: [[0, 0], [320, -10]] }, ellipse];
    expect(route(corner)).toEqual(corner);
    expect(inspectNativeReadability(corner)).toEqual([]);
  });
});


it('separates overlapping branches exiting a diamond decision node', () => {
  const decision: SceneElement = { id: 'gate', type: 'diamond', x: 0, y: 80, width: 120, height: 100 };
  const targetA = node('yes', 260, 100, 120, 60);
  const targetB = node('no', 260, 220, 120, 60);
  // Both arrows exit gate's right vertex along the same overlapping corridor.
  const branchYes: SceneElement = { id: 'e1', type: 'arrow', x: 120, y: 130, points: [[0, 0], [140, 0]],
    width: 140, height: 0, startBinding: { elementId: 'gate', focus: 0, gap: 1 }, endBinding: { elementId: 'yes', focus: 0, gap: 1 } };
  const branchNo: SceneElement = { id: 'e2', type: 'arrow', x: 120, y: 130, points: [[0, 0], [70, 0], [70, 120], [140, 120]],
    width: 140, height: 120, startBinding: { elementId: 'gate', focus: 0, gap: 1 }, endBinding: { elementId: 'no', focus: 0, gap: 1 } };
  const scene = [decision, targetA, targetB, branchYes, branchNo];
  const routed = separateDraftBranches(scene, new Set(['e1', 'e2']));
  const r1 = routed.find(e => e.id === 'e1')!;
  const r2 = routed.find(e => e.id === 'e2')!;
  expect(pathPoints(r1)).not.toEqual(pathPoints(r2));
  // One of the overlapping diamond branches should be rerouted cleanly to eliminate shared-stem overlap.
  expect(pathPoints(r2)?.[0]).not.toEqual([120, 130]);
});
