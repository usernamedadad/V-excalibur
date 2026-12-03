import { expect, it } from 'vitest';
import { restoreRegionPorts } from './regionPorts';
import type { NativeSkeleton } from './protocol';
const panels: NativeSkeleton[] = [0, 200, 400].map((y, i) => ({ id: `r${i}`, type: 'rectangle', x: 0, y, width: 900, height: 140 }));
const link: NativeSkeleton = { id: 'link', type: 'arrow', x: 0, y: 0,
  connection: { start: { id: 'r0', side: 'bottom' }, end: { id: 'r1', side: 'top' } } };
it('does not lock a local straight connection through an unrelated subject',()=>{
  const a:NativeSkeleton={id:'a',type:'rectangle',x:50,y:30,width:70,height:60};
  const b:NativeSkeleton={id:'b',type:'rectangle',x:400,y:30,width:70,height:60};
  const obstacle:NativeSkeleton={id:'obstacle',type:'rectangle',x:210,y:30,width:80,height:60};
  const edge:NativeSkeleton={id:'edge',type:'arrow',x:0,y:0,
    connection:{start:{id:'a',side:'right' as const},end:{id:'b',side:'left' as const}}};
  const result=restoreRegionPorts([...panels,a,b,obstacle,{...edge,x:120,y:60,points:[[0,0],[280,0]],
    startBinding:{elementId:'a'},endBinding:{elementId:'b'}}],[...panels,a,b,obstacle,edge]);
  expect(result.locked.has('edge')).toBe(false);
});
it('restores intended boundary ports after SDK side snapping, using measured region bounds', () => {
  const measured = panels.map(p => ({ ...p, height: p.id === 'r0' ? 150 : p.height }));
  const drifted = { id: 'link', type: 'arrow', x: 901, y: 75, points: [[0, 0], [15, 0], [15, 195], [0, 195]],
    startBinding: { elementId: 'r0' }, endBinding: { elementId: 'r1' } };
  const result = restoreRegionPorts([...measured, drifted], [...panels, link]);
  const edge = result.elements.at(-1)!;
  expect(result.locked.has('link')).toBe(true);
  expect(edge.x).toBe(450); expect(edge.y).toBe(150);
  expect(edge.points).toEqual([[0, 0], [0, 50]]);
  // In the real SDK a zero gap targets the internal focus on native movement.
  expect((edge.startBinding as { gap: number }).gap).toBeGreaterThan(0);
  expect((edge.endBinding as { gap: number }).gap).toBeGreaterThan(0);
  expect(result.elements.slice(0, 3)).toEqual(measured);
});
it('preserves authored corridors, node-level links and manual edges absent from the request', () => {
  const channel: NativeSkeleton = { ...link, connection: { ...link.connection!, channels: [{ axis: 'x', side: 'max', of: ['r0', 'r1'], gap: 40 }] } };
  const scene = [...panels, { id: 'link', type: 'arrow', x: 1000, y: 100, points: [[0, 0], [0, 200]] }];
  expect(restoreRegionPorts(scene, [...panels, channel]).elements).toEqual(scene);
  expect(restoreRegionPorts(scene, panels).locked.size).toBe(0);
});
it('restores a direct outer source port after measurement without restoring a remote link', () => {
  const source: NativeSkeleton = { id: 'source', type: 'rectangle', x: 300, y: -100, width: 100, height: 60 };
  const target: NativeSkeleton = { id: 'target', type: 'rectangle', x: 300, y: 20, width: 100, height: 60 };
  const edge: NativeSkeleton = { id: 'entry', type: 'arrow', x: 0, y: 0,
    connection: { start: { id: 'source', side: 'bottom' }, end: { id: 'target', side: 'top' } } };
  const scene = [...panels, source, target, { id: 'entry', type: 'arrow', x: 400, y: -70, points: [[0, 0], [30, 0], [30, 120]] }];
  const result = restoreRegionPorts(scene, [...panels, source, target, edge]);
  expect(result.locked.has('entry')).toBe(true);
  expect(result.elements.at(-1)).toMatchObject({ x: 350, y: -40, points: [[0, 0], [0, 60]] });
  const remote = { ...source, y: -400 };
  expect(restoreRegionPorts([...panels, remote, target, scene.at(-1)!], [...panels, remote, target, edge]).locked.size).toBe(0);
});
