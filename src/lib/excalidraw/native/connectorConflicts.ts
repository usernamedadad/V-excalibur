import type { SceneElement } from './design';
import { pathPoints, type Point } from './pathGeometry';

const cross = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0];
const subtract = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];

/** Interior/bend crossings and collinear shared strokes; mutual terminal touches are counted as crowding. */
export function connectorConflict(a: Point[], b: Point[]): number {
  let cost = 0;
  const intersections = new Set<string>();
  const terminal = (p: Point, path: Point[]) => [path[0], path.at(-1)!].some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < .01);
  for (let i = 1; i < a.length; i++) {
    for (let j = 1; j < b.length; j++) {
      const u = subtract(a[i], a[i - 1]), v = subtract(b[j], b[j - 1]);
      const offset = subtract(b[j - 1], a[i - 1]), divisor = cross(u, v);
      if (Math.abs(divisor) > .01) {
        const t = cross(offset, v) / divisor, s = cross(offset, u) / divisor;
        if (t < -.00001 || t > 1.00001 || s < -.00001 || s > 1.00001) continue;
        const p: Point = [a[i - 1][0] + t * u[0], a[i - 1][1] + t * u[1]];
        if (!terminal(p, a) || !terminal(p, b)) intersections.add(`${p[0].toFixed(2)},${p[1].toFixed(2)}`);
        continue;
      }
      if (Math.abs(cross(offset, u)) > .01 || Math.hypot(...u) < .01) continue;
      const axis = Math.abs(u[0]) >= Math.abs(u[1]) ? 0 : 1;
      const overlap = Math.min(Math.max(a[i - 1][axis], a[i][axis]), Math.max(b[j - 1][axis], b[j][axis]))
        - Math.max(Math.min(a[i - 1][axis], a[i][axis]), Math.min(b[j - 1][axis], b[j][axis]));
      if (overlap > 3) cost += 60 + overlap;
    }
  }
  // Arrowheads crowded at one contact are ambiguous even when the strokes diverge.
  for (const p of [a[0], a.at(-1)!]) {
    for (const q of [b[0], b.at(-1)!]) {
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 10) cost += 40;
    }
  }
  return cost + intersections.size * 40;
}

export function connectorConflicts(arrow: SceneElement, scene: readonly SceneElement[]) {
  const path = pathPoints(arrow);
  return path ? scene.filter(e => e.id !== arrow.id && e.type === 'arrow' && !e.isDeleted && e.opacity !== 0)
    .flatMap(e => { const other = pathPoints(e); return other ? [{ id: e.id, cost: connectorConflict(path, other) }] : []; })
    .filter(item => item.cost > 0) : [];
}
