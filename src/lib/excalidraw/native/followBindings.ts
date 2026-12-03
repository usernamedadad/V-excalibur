import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';

type Point = [number, number];
const geometry = ['x', 'y', 'width', 'height', 'angle'] as const;
const rotate = ([x, y]: Point, angle: number): Point => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];

/** Include geometry changed by conversion, not only IDs explicitly emitted by the model. */
export function changedGeometryIds(base: ReadonlyMap<string, SceneElement>, elements: readonly SceneElement[]): string[] {
  return elements.filter(element => {
    const before = base.get(element.id);
    return before && [...geometry, 'points'].some(field => JSON.stringify(element[field]) !== JSON.stringify(before[field]));
  }).map(element => element.id);
}

function moveContact(point: Point, before: SceneElement, after: SceneElement): Point {
  const center = (element: SceneElement): Point => [Number(element.x) + Number(element.width) / 2, Number(element.y) + Number(element.height) / 2];
  const a = center(before), b = center(after);
  const local = rotate([point[0] - a[0], point[1] - a[1]], -Number(before.angle || 0));
  const moved = rotate([local[0] * Number(after.width) / Number(before.width), local[1] * Number(after.height) / Number(before.height)], Number(after.angle || 0));
  return [b[0] + moved[0], b[1] + moved[1]];
}

/** A moved bound target also changes its existing connector. Preserve explicit
 * model paths and manual bends; do not route unrelated or rotated/elbow arrows. */
export function followBoundArrows(base: ReadonlyMap<string, SceneElement>, changes: readonly NativeSkeleton[]): NativeSkeleton[] {
  const explicit = new Set(changes.map(element => element.id));
  const targets = new Map(base);
  changes.forEach(element => targets.set(element.id, { ...base.get(element.id), ...element }));
  return [...base.values()].flatMap(arrow => {
    if (arrow.type !== 'arrow' || explicit.has(arrow.id) || arrow.angle || arrow.elbowed || arrow.isDeleted || !Array.isArray(arrow.points)) return [];
    const world = (arrow.points as Point[]).map(([x, y]): Point => [Number(arrow.x) + x, Number(arrow.y) + y]);
    if (world.length < 2 || !world.flat().every(Number.isFinite)) return [];
    const endpoint = (side: 'start' | 'end', point: Point): Point => {
      const binding = arrow[`${side}Binding`] as { elementId?: string } | null;
      const old = binding?.elementId && base.get(binding.elementId), next = binding?.elementId && targets.get(binding.elementId);
      if (!old || !next || !geometry.some(field => Number(old[field] || 0) !== Number(next[field] || 0))) return point;
      if (![old.width, old.height, next.width, next.height].every(value => Number(value) > 0)) return point;
      return moveContact(point, old, next);
    };
    const start = endpoint('start', world[0]), end = endpoint('end', world.at(-1)!);
    const startDelta: Point = [start[0] - world[0][0], start[1] - world[0][1]];
    const endDelta: Point = [end[0] - world.at(-1)![0], end[1] - world.at(-1)![1]];
    if ([...startDelta, ...endDelta].every(value => Math.abs(value) < 1e-8)) return [];
    // When both targets translate together, carry the whole existing path.
    const together = startDelta.every((value, index) => Math.abs(value - endDelta[index]) < 1e-8);
    const points = world.map((point, index): Point => together ? [point[0] + startDelta[0], point[1] + startDelta[1]]
      : index === 0 ? start : index === world.length - 1 ? end : point);
    const [x, y] = points[0];
    const binding = (side: 'start' | 'end') => {
      const value = arrow[`${side}Binding`] as { elementId?: string } | null;
      return value?.elementId ? { id: value.elementId } : undefined;
    };
    return [{ id: arrow.id, type: 'arrow', x, y, points: points.map(([a, b]): Point => [a - x, b - y]), start: binding('start'), end: binding('end') }];
  });
}
