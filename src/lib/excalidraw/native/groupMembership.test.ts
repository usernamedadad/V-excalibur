import { expect, it } from 'vitest';
import { NativeDesign } from './design';
import { recordSchema } from './protocol';
import source from './__fixtures__/camping-group-membership.json';
import { normalizeSkeleton } from './normalizeSkeleton';

it('completes the actual failed camping response without dropping any subjects or changing geometry', () => {
  const design = new NativeDesign();
  const normalized = source.elements.map(normalizeSkeleton);
  design.accept(recordSchema.parse({ type: 'upsert', elements: normalized }));
  expect(() => design.accept({ type: 'finish', title: '露营指南' })).not.toThrow();
  expect(design.changes.size).toBe(source.elements.length);
  for (const original of normalized as Array<Record<string, unknown> & { id: string }>) {
    const { children: originalChildren, ...before } = original as Record<string, unknown>;
    const { children: resolvedChildren, ...after } = design.changes.get(original.id)!;
    expect(after).toEqual(before);
    if (!originalChildren) expect(resolvedChildren).toBeUndefined();
  }
  expect(design.changes.get('checklist-bg')?.children).toEqual(expect.arrayContaining(['check1-box', 'check1-mark', 'check1-label', 'check4-label']));
  expect(design.changes.get('region-camp')?.children).toContain('camp-tent-roof');
});
it('keeps unknown references invalid and reports every affected element in one correction', () => {
  const design = new NativeDesign();
  design.accept(recordSchema.parse({ type: 'upsert', elements: [
    { id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 60, children: ['missing-a'] },
    { id: 'b', type: 'rectangle', x: 0, y: 100, width: 100, height: 60, children: ['missing-b'] },
  ] }));
  expect(() => design.accept({ type: 'finish', title: '检查' })).toThrow(/missing-a.*missing-b/);
});
it('does not reinterpret an arrow endpoint group as a visible element', () => {
  const design = new NativeDesign();
  design.accept(recordSchema.parse({ type: 'upsert', elements: [
    { id: 'part', type: 'rectangle', x: 0, y: 0, width: 100, height: 60, groupIds: ['drawing'] },
    { id: 'edge', type: 'arrow', x: 0, y: 0, points: [[0, 0], [200, 0]], end: { id: 'drawing' } },
  ] }));
  expect(() => design.accept({ type: 'finish', title: '检查' })).toThrow('drawing');
});
