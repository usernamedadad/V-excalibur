import { expect, it } from 'vitest';
import { fitSubjectContents } from './subjectContents';
import type { SceneElement } from './design';
import { skeletonSchema } from './protocol';
const scene = (): SceneElement[] => [
  { id: 'card', type: 'rectangle', x: 100, y: 100, width: 200, height: 110 },
  { id: 'label', type: 'text', containerId: 'card', text: '群众上报', x: 168, y: 180, width: 64, height: 20, fontSize: 16 },
  { id: 'icon', type: 'rectangle', x: 158, y: 108, width: 84, height: 92, customData: { autoFlowLibrary: { instanceId: 'icon' } } },
  { id: 'part', type: 'text', text: 'Users', x: 170, y: 175, width: 56, height: 25, fontSize: 20, customData: { autoFlowLibrary: { instanceId: 'icon' } } },
];
it('separates an explicitly owned library asset and free caption, without changing a nearby unowned caption', () => {
  const before = scene();
  before[0].height = 140;
  Object.assign(before[1], { containerId: null, y: 190, text: '主数据库' });
  const declarations = [
    skeletonSchema.parse({ ...before[0], children: ['icon', 'label'] }),
    skeletonSchema.parse({ id: 'icon', type: 'library', libraryItemId: 'stock', x: 158, y: 108, width: 84, height: 92 }),
    skeletonSchema.parse({ id: 'label', type: 'text', x: 168, y: 190, text: '主数据库', fontSize: 16 }),
  ];
  expect(fitSubjectContents(before)).toEqual(before);
  const after = fitSubjectContents(before, declarations);
  expect(after[0]).toEqual(before[0]);
  expect(after[1]).toEqual(before[1]);
  expect(Number(after[2].y) + Number(after[2].height)).toBeLessThanOrEqual(182);
  expect(fitSubjectContents(after, declarations)).toEqual(after);
});

it('fits complete compound artwork away from an SDK-owned card label without moving the card or changing text', () => {
  const before = scene(), snapshot = structuredClone(before), after = fitSubjectContents(before);
  expect(before).toEqual(snapshot);
  expect(after[0]).toEqual(before[0]); expect(after[1]).toEqual(before[1]);
  expect(Number(after[2].y) + Number(after[2].height)).toBeLessThanOrEqual(172);
  expect(Number(after[2].width) / Number(after[2].height)).toBeCloseTo(84 / 92);
  expect(after[3].text).toBe('Users');
  expect(fitSubjectContents(after)).toEqual(after);
});
it('keeps art unchanged when no readable slot exists and preserves unrelated elements', () => {
  const before = scene(); before[0].height = 40;
  expect(fitSubjectContents(before)).toEqual(before);
  const clear = scene(); clear[1].y = 240;
  expect(fitSubjectContents(clear)).toEqual(clear);
});

it('uses explicit inside ownership to fit partially outside art and its intact label without resizing the card', () => {
  const before = scene(); before[0].height = 140;
  Object.assign(before[1], { x: 145, y: 148, width: 110, height: 44 });
  Object.assign(before[2], { x: 160, y: 90, width: 80, height: 80 });
  Object.assign(before[3], { x: 166, y: 145, width: 68, height: 20 });
  const declarations = [skeletonSchema.parse({ id: 'card', type: 'rectangle', x: 100, y: 100, width: 200, height: 140, children: ['icon'] })];
  const after = fitSubjectContents(before, declarations);
  expect(after[0]).toEqual(before[0]); expect(after[1]).toMatchObject({ text: '群众上报', fontSize: 16, verticalAlign: 'bottom' });
  expect(Number(after[2].y)).toBeGreaterThanOrEqual(110);
  expect(Number(after[2].y) + Number(after[2].height)).toBeLessThanOrEqual(Number(after[1].y) - 8);
  expect(fitSubjectContents(after, declarations)).toEqual(after);
  // A unique, mostly-inside compact card now also recovers its straddling icon.
  expect(Number(fitSubjectContents(before)[2].y)).toBeGreaterThanOrEqual(110);
});

it('balances an intact bound label with artwork wholly inside a compact card, without interpreting its words', () => {
  const before = scene(); before[0].height = 140;
  Object.assign(before[1], { x: 145, y: 148, width: 110, height: 44, text: '无关命名 A' });
  Object.assign(before[2], { x: 160, y: 105, width: 80, height: 80 });
  Object.assign(before[3], { x: 166, y: 160, width: 68, height: 20 });
  const after = fitSubjectContents(before);
  expect(after[0]).toEqual(before[0]); expect(after[1]).toMatchObject({ text: '无关命名 A', fontSize: 16, verticalAlign: 'bottom' });
  expect(Number(after[2].y) + Number(after[2].height)).toBeLessThanOrEqual(Number(after[1].y) - 8);
  expect(fitSubjectContents(after)).toEqual(after);
});
