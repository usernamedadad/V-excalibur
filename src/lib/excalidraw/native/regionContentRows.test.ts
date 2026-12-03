import { expect, it } from 'vitest';
import { layoutRegionContentRows } from './regionContentRows';
import { skeletonSchema, type NativeSkeleton } from './protocol';
import type { SceneElement } from './design';
import { NativeDesign } from './design';

const measure = (e: SceneElement) => [Number(e.x), Number(e.y), Number(e.x) + Number(e.width), Number(e.y) + Number(e.height)];
const base = (): NativeSkeleton[] => [
  { id: 'scope', type: 'rectangle', x: 0, y: 100, width: 600, height: 300,
    children: ['heading', 'a', 'b', 'shared'], contentRows: [['a', 'b'], ['shared']] },
  { id: 'heading', type: 'text', x: 20, y: 120, width: 100, height: 25, text: '同一个职责范围' },
  { id: 'a', type: 'rectangle', x: 30, y: 180, width: 100, height: 60 },
  { id: 'b', type: 'rectangle', x: 180, y: 180, width: 100, height: 80 },
  { id: 'shared', type: 'rectangle', x: 330, y: 180, width: 200, height: 60 },
];

it('executes model-chosen convergence rows without changing membership or inventing arrows', () => {
  const source = base(), snapshot = structuredClone(source);
  const result = layoutRegionContentRows(source, source, measure);
  const a = result.find(e => e.id === 'a')!, b = result.find(e => e.id === 'b')!, hub = result.find(e => e.id === 'shared')!;
  expect(Number(a.y) + Number(a.height) / 2).toBe(Number(b.y) + Number(b.height) / 2);
  expect(Number(hub.y)).toBeGreaterThan(Number(b.y) + Number(b.height));
  expect(Number(hub.x) + Number(hub.width) / 2).toBe(300);
  expect(source).toEqual(snapshot);
  expect(result.map(e => e.id)).toEqual(source.map(e => e.id));
  expect(result[0]).toMatchObject({ children: source[0].children, contentRows: source[0].contentRows });
  expect(result.some(e => e.type === 'arrow')).toBe(false);
  expect(layoutRegionContentRows(result, source, measure)).toEqual(result);
});

it('keeps server-side coordinates finite before native text dimensions have been measured', () => {
  const source = base();
  delete source[1].width; delete source[1].height;
  const result = layoutRegionContentRows(source, source, measure);
  result.forEach(e => {
    expect(Number.isFinite(Number(e.x))).toBe(true); expect(Number.isFinite(Number(e.y))).toBe(true);
    if (e.type === 'rectangle') {
      expect(Number.isFinite(Number(e.width))).toBe(true); expect(Number.isFinite(Number(e.height))).toBe(true);
    }
  });
  result.forEach(e => expect(skeletonSchema.safeParse(e).success).toBe(true));
});

it('moves nested scopes, complete library instances and bound labels together', () => {
  const source = base();
  source[1] = { ...source[1], text: 'Unfamiliar scope' };
  source[2] = { ...source[2], width: 300, height: 140, children: ['icon'], contentRows: [['icon']] };
  source[0] = { ...source[0], width: 900, height: 420 };
  source.push({ id: 'icon', type: 'library', libraryItemId: 'test', x: 40, y: 210, width: 90, height: 90 });
  const measured = source.map(e => e.id === 'icon' ? { ...e, type: 'rectangle',
    customData: { autoFlowLibrary: { instanceId: 'icon' } } } : e);
  measured.push({ id: 'part', type: 'text', text: 'Asset caption', x: 50, y: 270, width: 70, height: 20,
    customData: { autoFlowLibrary: { instanceId: 'icon' } } } as never);
  measured.push({ id: 'shared-label', type: 'text', containerId: 'shared', text: '共享组件', x: 380, y: 200,
    width: 100, height: 20 } as never);
  const result = layoutRegionContentRows(measured, source, measure);
  const icon = result.find(e => e.id === 'icon')!, part = result.find(e => e.id === 'part')!;
  const hub = result.find(e => e.id === 'shared')!, label = result.find(e => e.id === 'shared-label')!;
  expect(Number(part.x) - Number(icon.x)).toBe(10);
  expect(Number(part.y) - Number(icon.y)).toBe(60);
  expect(Number(label.x) - Number(hub.x)).toBe(50);
  expect(Number(label.y) - Number(hub.y)).toBe(20);
  expect(label.text).toBe('共享组件');
  expect(layoutRegionContentRows(result, source, measure)).toEqual(result);
});

it('keeps explicitly grouped captions with their subject and opens space between existing sibling scopes', () => {
  const source = base();
  source[0] = { ...source[0], height: 150 };
  source[2] = { ...source[2], groupIds: ['subject-a'] };
  source.push({ id: 'caption-a', type: 'text', x: 35, y: 250, width: 90, height: 20, text: '角色甲', groupIds: ['subject-a'] },
    { id: 'next-scope', type: 'rectangle', x: 0, y: 270, width: 600, height: 120, children: ['next-title'] },
    { id: 'next-title', type: 'text', x: 20, y: 290, width: 100, height: 25, text: '后续范围' },
    { id: 'aside', type: 'rectangle', x: 700, y: 100, width: 200, height: 180 });
  const result = layoutRegionContentRows(source, source, measure), byId = new Map(result.map(e => [e.id, e]));
  const a = byId.get('a')!, caption = byId.get('caption-a')!, next = byId.get('next-scope')!;
  expect(Number(caption.x) - Number(a.x)).toBe(5);
  expect(Number(caption.y) - Number(a.y)).toBe(70);
  expect(Number(next.y)).toBeGreaterThanOrEqual(Number(byId.get('scope')!.y) + Number(byId.get('scope')!.height) + 32);
  expect(Number(byId.get('next-title')!.y) - Number(next.y)).toBe(20);
  expect(byId.get('aside')).toEqual(source.at(-1));
  expect(layoutRegionContentRows(result, source, measure)).toEqual(result);
  expect(result.map(e => e.id)).toEqual(source.map(e => e.id));
});

it('does not reformat undeclared freeboards, incomplete rows or scopes blocked by another subject', () => {
  const source = base();
  expect(layoutRegionContentRows(source, source.map(e => ({ ...e, contentRows: undefined })), measure)).toBe(source);
  expect(layoutRegionContentRows(source.filter(e => e.id !== 'b'), source, measure)).toEqual(source.filter(e => e.id !== 'b'));
  const narrow = base(); narrow[0] = { ...narrow[0], height: 100 };
  const blocked = [...narrow, { id: 'other', type: 'rectangle', x: 0, y: 205, width: 600, height: 100 }];
  expect(layoutRegionContentRows(blocked, narrow, measure)).toEqual(blocked);
  const notes = base(); notes[0] = { ...notes[0], children: [...notes[0].children!, 'note'] };
  const note = { id: 'note', type: 'text', x: 200, y: 285, width: 200, height: 30, text: '不属于布局行的说明' };
  expect(layoutRegionContentRows([...notes, note], notes, measure)).toEqual([...notes, note]);
});

it('validates row references through the existing streaming contract, including forward references', () => {
  const source = base();
  const design = new NativeDesign();
  design.accept({ type: 'upsert', elements: [skeletonSchema.parse(source[0])] });
  expect(design.ready(source[0])).toBe(false);
  design.accept({ type: 'upsert', elements: source.slice(1).map(e => skeletonSchema.parse(e)) });
  expect(() => design.accept({ type: 'finish', title: '任意职责范围' })).not.toThrow();
  for (const contentRows of [[['a', 'missing']], [['a'], ['a']], [['scope']]]) {
    expect(skeletonSchema.safeParse({ ...source[0], contentRows }).success).toBe(false);
  }
  expect(skeletonSchema.safeParse({ ...source[0], type: 'arrow' }).success).toBe(false);
});

it('preserves authored icon-caption associations when a row omits ownership of free business text', () => {
  const source = base();
  source[2] = { id: 'a', type: 'library', libraryItemId: 'document', x: 30, y: 180, width: 100, height: 60 };
  const caption: NativeSkeleton = { id: 'business-caption', type: 'text', x: 30, y: 250, text: '原始资料' };
  for (const text of [caption, { ...caption, width: 100, height: 25 }]) {
    const elements = [...source, text];
    expect(layoutRegionContentRows(elements, elements, measure)).toBe(elements);
  }
  const grouped = [...source.map(e => e.id === 'a' ? { ...e, groupIds: ['document-subject'] } : e),
    { ...caption, width: 100, height: 25, groupIds: ['document-subject'] }];
  const arranged = layoutRegionContentRows(grouped, grouped, measure);
  const icon = arranged.find(e => e.id === 'a')!, text = arranged.find(e => e.id === caption.id)!;
  expect(Number(icon.x)).not.toBe(30);
  expect(Number(text.x) - Number(icon.x)).toBe(0);
  expect(Number(text.y) - Number(icon.y)).toBe(70);
});
