import { expect, it } from 'vitest';
import { normalizeSkeleton } from './normalizeSkeleton';
import { skeletonSchema } from './protocol';

it('preserves explicit absence of arrowheads written as none in a real model correction', () => {
  const source = { id: 'arrow-borrow-cache', type: 'arrow', x: 0, y: 0,
    strokeStyle: 'dashed', startArrowhead: 'none', endArrowhead: 'arrow',
    connection: { start: { id: 'svc-borrow', side: 'bottom' }, end: { id: 'sup-cache', side: 'top' } } };
  const result = skeletonSchema.parse(normalizeSkeleton(source));
  expect(result).toEqual({ ...source, startArrowhead: null });
  expect(source.startArrowhead).toBe('none');
  expect(normalizeSkeleton(result)).toEqual(result);
  const line = { id: 'line', type: 'line', x: 0, y: 0, points: [[0, 0], [100, 0]],
    startArrowhead: 'none', endArrowhead: 'none' };
  expect(skeletonSchema.parse(normalizeSkeleton(line))).toMatchObject({ startArrowhead: null, endArrowhead: null });
  expect(skeletonSchema.safeParse(normalizeSkeleton({ ...source, endArrowhead: 'unknown' })).success).toBe(false);
});

it('normalizes an exact numeric spelling of the supported roundness style', () => {
  const source = { id: 'box', type: 'rectangle', x: 0, y: 0, width: 100, height: 60, roundness: { type: '3' } };
  expect(skeletonSchema.parse(normalizeSkeleton(source)).roundness).toEqual({ type: 3 });
  expect(source.roundness.type).toBe('3');
});
it('lets the measured declarative connection determine its origin without accepting a competing path', () => {
  const source = { id: 'link', type: 'arrow', x: 123, y: 456,
    connection: { start: { id: 'a', side: 'bottom' }, end: { id: 'b', side: 'top' } } };
  expect(skeletonSchema.parse(normalizeSkeleton(source))).toMatchObject({ x: 0, y: 0, connection: source.connection });
  expect(skeletonSchema.safeParse(normalizeSkeleton({ ...source, points: [[0, 0], [10, 10]] })).success).toBe(false);
});
it('preserves a misplaced declarative corridor without changing its references or endpoints', () => {
  const channels = [{ axis: 'x', side: 'max', of: ['panel'], gap: 32 }];
  const source = { id: 'edge', type: 'arrow', x: 0, y: 0, channels,
    connection: { start: { id: 'queue', side: 'right' }, end: { id: 'index', side: 'right' } } };
  const result = skeletonSchema.parse(normalizeSkeleton(source));
  expect(result.connection).toEqual({ ...source.connection, channels });
  expect(result).not.toHaveProperty('channels');
  expect(source).toHaveProperty('channels', channels);
  expect(source.connection).not.toHaveProperty('channels');
  expect(normalizeSkeleton(result)).toEqual(result);
});
it('still rejects conflicting, malformed and ownerless corridors', () => {
  const channels = [{ axis: 'x', side: 'max', of: ['panel'], gap: 32 }];
  const connection = { start: { id: 'a', side: 'right' }, end: { id: 'b', side: 'left' } };
  for (const value of [
    { type: 'arrow', connection: { ...connection, channels }, channels },
    { type: 'arrow', connection, channels: [{ ...channels[0], gap: -1 }] },
    { type: 'arrow', connection, channels: [{ ...channels[0], unknown: true }] },
    { type: 'arrow', points: [[0, 0], [100, 0]], channels },
    { type: 'line', points: [[0, 0], [100, 0]], channels },
  ]) expect(skeletonSchema.safeParse(normalizeSkeleton({ id: 'edge', x: 0, y: 0, ...value })).success).toBe(false);
});
it('uses the explicitly repeated vector of an unbound two-point line', () => {
  const source = { id: 'mark', type: 'line', x: 20, y: 30, width: 0, height: 8, points: [[0, 0], [0, null]] };
  expect(skeletonSchema.parse(normalizeSkeleton(source)).points).toEqual([[0, 0], [0, 8]]);
});
it('does not invent missing geometry for connectors, contradictory vectors or longer paths', () => {
  const base = { id: 'edge', type: 'line', x: 20, y: 30, width: 0, height: 8, points: [[0, 0], [0, null]] };
  for (const value of [{ ...base, type: 'arrow' }, { ...base, start: { id: 'a' } },
    { ...base, points: [[0, 0], [1, null]] }, { ...base, points: [[0, 0], [0, 4], [0, null]] },
    { ...base, width: undefined }]) expect(skeletonSchema.safeParse(normalizeSkeleton(value)).success).toBe(false);
});
