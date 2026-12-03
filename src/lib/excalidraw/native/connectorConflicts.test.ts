import { expect, it } from 'vitest';
import { connectorConflict } from './connectorConflicts';

it('detects diagonal intersections and crossings precisely at an internal bend', () => {
  expect(connectorConflict([[0, 0], [100, 100]], [[0, 100], [100, 0]])).toBe(40);
  expect(connectorConflict([[0, 0], [50, 0], [50, 100]], [[0, -50], [100, 50]])).toBe(40);
});
it('detects a terminal merging into another arrow mid-path, but does not double count a bend', () => {
  expect(connectorConflict([[50, -50], [50, 0]], [[0, 0], [50, 0], [100, 0]])).toBe(40);
});
it('counts shared strokes and crowded contacts, preserving separated parallel paths', () => {
  expect(connectorConflict([[0, 0], [100, 0]], [[50, 0], [150, 0]])).toBe(110);
  expect(connectorConflict([[0, 0], [100, 0]], [[0, 20], [100, 20]])).toBe(0);
  expect(connectorConflict([[0, 0], [100, 0]], [[0, 0], [0, 100]])).toBe(40);
});
