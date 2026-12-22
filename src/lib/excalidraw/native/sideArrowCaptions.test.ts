import { expect, it } from 'vitest';
import { detachSideArrowCaptions, followSideArrowCaptions, sideArrowCaptionSnapshot } from './sideArrowCaptions';
import type { SceneElement } from './design';

const scene: SceneElement[] = [
  { id: 'a', type: 'rectangle', x: 100, y: 0, width: 200, height: 80 },
  { id: 'b', type: 'rectangle', x: 100, y: 180, width: 200, height: 80 },
  { id: 'edge', type: 'arrow', x: 200, y: 81, width: 0, height: 98, points: [[0, 0], [0, 98]],
    startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' }, boundElements: [{ id: 'caption', type: 'text' }] },
  { id: 'caption', type: 'text', containerId: 'edge', x: 72, y: 120, width: 120, height: 20,
    text: '构建计算节点', fontSize: 14, version: 1, strokeColor: '#d43' },
];
const detach = () => detachSideArrowCaptions(scene, new Set(['edge']));

it('keeps a side caption editable without the native renderer recentering it on the arrow', () => {
  const result = detach(), caption = result.find(e => e.id === 'caption')!;
  expect(caption).toMatchObject({ x: 72, y: 120, text: '构建计算节点', containerId: null,
    customData: { autoFlowConnectorCaption: { arrowId: 'edge', captionId: 'caption' } } });
  expect(result.find(e => e.id === 'edge')).toMatchObject({ points: [[0, 0], [0, 98]], boundElements: [] });
  expect(result.slice(0, 2)).toEqual(scene.slice(0, 2));
  expect(detachSideArrowCaptions(scene, new Set())).toEqual(scene);
  const inline = scene.map(e => e.id === 'caption' ? { ...e, x: 140 } : e);
  expect(detachSideArrowCaptions(inline, new Set(['edge']))).toEqual(inline);
});

it('follows native connector translation without moving nodes or changing text and is stable on subsequent changes', () => {
  const previous = detach();
  const moved = previous.map(e => e.id === 'caption' ? e : { ...e, x: Number(e.x) + 40, y: Number(e.y) + 60 });
  const result = followSideArrowCaptions(previous, moved), caption = result.find(e => e.id === 'caption')!;
  expect(caption).toMatchObject({ x: 112, y: 180, text: '构建计算节点', strokeColor: '#d43', version: 2 });
  expect(result.filter(e => e.id !== 'caption')).toEqual(moved.filter(e => e.id !== 'caption'));
  expect(followSideArrowCaptions(result, result)).toBe(result);
});

it('respects explicit caption movement, imports and duplicated caption IDs', () => {
  const previous = detach();
  const moved = previous.map(e => e.id === 'edge' ? { ...e, x: 240 } : e.id === 'caption' ? { ...e, x: 112 } : e);
  expect(followSideArrowCaptions(previous, moved)).toBe(moved);
  expect(followSideArrowCaptions([], moved)).toBe(moved);
  const duplicate = { ...previous.at(-1)!, id: 'copy-caption' };
  const next = [...previous.map(e => e.id === 'edge' ? { ...e, x: 240 } : e), duplicate];
  expect(followSideArrowCaptions(previous, next).find(e => e.id === 'copy-caption')).toEqual(duplicate);
});

it('retains prior connector geometry when the native canvas mutates its live objects in place', () => {
  const live = detach(), before = sideArrowCaptionSnapshot(live);
  live.find(e => e.id === 'edge')!.x = 240;
  live.find(e => e.id === 'a')!.x = 140; live.find(e => e.id === 'b')!.x = 140;
  const next = followSideArrowCaptions(before, live);
  expect(next.find(e => e.id === 'caption')).toMatchObject({ x: 112, y: 120 });
  expect(before.find(e => e.id === 'edge')?.x).toBe(200);
});

it('deletes the owned caption with its connector and restores it on undo while respecting independently deleted text', () => {
  const previous = detach();
  const erased = previous.map(e => e.id === 'edge' ? { ...e, isDeleted: true } : e);
  const result = followSideArrowCaptions(previous, erased);
  expect(result.find(e => e.id === 'caption')?.isDeleted).toBe(true);
  const undone = result.map(e => e.id === 'edge' ? { ...e, isDeleted: false } : e);
  expect(followSideArrowCaptions(result, undone).find(e => e.id === 'caption')?.isDeleted).toBe(false);
  const manual = previous.map(e => e.id === 'caption' ? { ...e, isDeleted: true } : e);
  expect(followSideArrowCaptions(previous, manual)).toBe(manual);
});

it('does not move side captions when hydration only recenters an arrow origin',()=>{
 const previous=detach().map(e=>e.id==='edge'?{...e,x:199.5,y:80.5,points:[[.5,.5],[.5,98.5]],width:1,height:99}:e);
 const normalized=previous.map(e=>e.id==='edge'?{...e,x:200,y:81,points:[[0,0],[0,98]],width:0,height:98}:e);
 expect(followSideArrowCaptions(previous,normalized)).toBe(normalized);
});

it('does not reposition an explicitly locked side caption during connector movement',()=>{
 const previous=detach().map(e=>e.id==='caption'?{...e,locked:true}:e);
 const next=previous.map(e=>e.id==='edge'?{...e,x:240}:e);
 expect(followSideArrowCaptions(previous,next)).toBe(next);
});
