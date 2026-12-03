import { expect, it } from 'vitest';
import { deduplicateOwnedLabels } from './ownedLabelDedup';
import type { NativeSkeleton } from './protocol';
const card: NativeSkeleton = { id: 'web', type: 'rectangle', x: 130, y: 135, width: 140, height: 75,
  label: { text: 'Web 端' }, children: ['web-caption'] };
const label = { id: 'web__label', type: 'text', x: 174, y: 185, width: 52, height: 20, text: 'Web 端', containerId: 'web' };
const caption = { id: 'web-caption', type: 'text', x: 160, y: 185, width: 52, height: 20, text: 'Web 端' };
it('keeps one complete bound business label for the reported duplicated client caption', () => {
  const before = [card, label, caption], original = structuredClone(before);
  const result = deduplicateOwnedLabels(before, [card]);
  expect(result.map(e => e.id)).toEqual(['web', 'web__label']);
  expect(result.find(e => e.id === label.id)).toBe(label);
  expect(before).toEqual(original);
});
it('preserves distinct text, intentional repetition at a separate position, and other cards', () => {
  for (const value of [{ ...caption, text: '浏览器访问' }, { ...caption, y: 240 }, { ...caption, id: 'other' }]) {
    expect(deduplicateOwnedLabels([card,label,value], [card])).toEqual([card,label,value]);
  }
});
it('preserves connected text subjects and lettering inside a library instance', () => {
  const edge: NativeSkeleton = { id: 'link', type: 'arrow', x: 0, y: 0,
    connection: { start: { id: caption.id, side: 'right' }, end: { id: 'other', side: 'left' } } };
  expect(deduplicateOwnedLabels([card,label,caption], [card,edge])).toHaveLength(3);
  const branded = { ...caption, customData: { autoFlowLibrary: { instanceId:'logo' } } };
  expect(deduplicateOwnedLabels([card,label,branded], [card])).toHaveLength(3);
});
