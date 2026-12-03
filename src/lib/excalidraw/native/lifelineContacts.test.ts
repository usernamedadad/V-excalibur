import { expect, it } from 'vitest';
import { reconcileEndpoints } from './endpoints';
import type { NativeSkeleton } from './protocol';

const header = { id: 'actor', type: 'rectangle', x: 40, y: 20, width: 120, height: 40 };
const life = { id: 'life', type: 'line', x: 100, y: 60, strokeStyle: 'dashed', points: [[0, 0], [0, 500]] };
const receiver = { id: 'receiver', type: 'rectangle', x: 350, y: 150, width: 20, height: 100 };
const message: NativeSkeleton = { id: 'message', type: 'arrow', x: 100, y: 200,
  points: [[0, 0], [250, 0]], start: { id: 'actor' }, end: { id: 'receiver' } };
const targets = new Map<string, Record<string, unknown>>([['actor', header], ['life', life], ['receiver', receiver]]);
it('keeps the event row instead of pulling a message back to its participant header', () => {
  const result = reconcileEndpoints(message, targets);
  expect(result).toMatchObject({ start: { id: 'life' }, end: { id: 'receiver' }, x: 100, y: 200, points: [[0, 0], [250, 0]] });
  expect(message.start).toEqual({ id: 'actor' });
  expect(reconcileEndpoints(result, targets)).toBe(result);
});
it('does not invent lifelines for an ordinary distant relationship or choose an ambiguous contact', () => {
  const plain = new Map(targets); plain.delete('life');
  expect(reconcileEndpoints(message, plain).start).toEqual(message.start);
  const ambiguous = new Map(targets); ambiguous.set('duplicate', { ...life, id: 'duplicate' });
  expect(reconcileEndpoints(message, ambiguous).start).toEqual(message.start);
});
it('does not remap diagonal messages, solid strokes or contacts outside the lifeline', () => {
  const solid = new Map(targets); solid.set('life', { ...life, strokeStyle: 'solid' });
  expect(reconcileEndpoints(message, solid).start).toEqual(message.start);
  expect(reconcileEndpoints({ ...message, points: [[0, 0], [250, 30]] }, targets).start).toEqual(message.start);
  expect(reconcileEndpoints({ ...message, y: 700 }, targets).start).toEqual(message.start);
});
