import type { SceneElement } from './design';

export type Point = [number, number];
export type Box = { x: number; y: number; right: number; bottom: number };
export type Obstacle = Box & { id: string; kind: 'text' | 'node'; element: SceneElement };
export const length = (points: Point[]) => points.slice(1).reduce((sum, point, index) => sum + Math.hypot(point[0] - points[index][0], point[1] - points[index][1]), 0);

export function pathPoints(element: SceneElement): Point[] | undefined {
  if (element.angle || element.elbowed || element.roundness || !Array.isArray(element.points)) return;
  const points = (element.points as Point[]).map(([x, y]): Point => [Number(element.x) + x, Number(element.y) + y]);
  if (points.length >= 2 && points.flat().every(Number.isFinite)) return points;
}

/** Strict interior intersection: touching a border or another line is not an obstruction. */
export function crossesBox(a: Point, b: Point, box: Box): boolean {
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-8) return false;
  let enter = 0, leave = 1;
  for (const [start, end, min, max] of [[a[0], b[0], box.x, box.right], [a[1], b[1], box.y, box.bottom]]) {
    const delta = end - start;
    if (Math.abs(delta) < 1e-9) { if (start <= min || start >= max) return false; continue; }
    const first = (min - start) / delta, last = (max - start) / delta;
    enter = Math.max(enter, Math.min(first, last));
    leave = Math.min(leave, Math.max(first, last));
    if (enter >= leave) return false;
  }
  return leave > enter;
}

export function crossesObstacle(a: Point, b: Point, obstacle: Obstacle): boolean {
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-8) return false;
  const element = obstacle.element;
  const rx = Number(element.width) / 2 - 2, ry = Number(element.height) / 2 - 2;
  const cx = Number(element.x) + Number(element.width) / 2, cy = Number(element.y) + Number(element.height) / 2;
  const angle = -Number(element.angle || 0);
  const local = ([x, y]: Point): Point => [(x - cx) * Math.cos(angle) - (y - cy) * Math.sin(angle), (x - cx) * Math.sin(angle) + (y - cy) * Math.cos(angle)];
  const p = local(a), q = local(b);
  if (element.type === 'ellipse') {
    const dx = (q[0] - p[0]) / rx, dy = (q[1] - p[1]) / ry;
    const t = Math.max(0, Math.min(1, -(p[0] / rx * dx + p[1] / ry * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] / rx + t * dx, p[1] / ry + t * dy) < 1 - 1e-8;
  }
  if (element.type === 'diamond') {
    const transform = ([x, y]: Point): Point => [x / rx + y / ry, x / rx - y / ry];
    return crossesBox(transform(p), transform(q), { x: -1, y: -1, right: 1, bottom: 1 });
  }
  return crossesBox(p, q, { x: -rx, y: -ry, right: rx, bottom: ry });
}

export function pathHits(points: Point[], obstacle: Obstacle) {
  return points.slice(1).some((point, index) => crossesObstacle(points[index], point, obstacle));
}

export function simplify(points: Point[]): Point[] {
  const result: Point[] = [];
  for (const point of points) {
    if (result.length && Math.hypot(point[0] - result.at(-1)![0], point[1] - result.at(-1)![1]) < .01) continue;
    const a = result.at(-2), b = result.at(-1);
    if (a && b && Math.abs((b[0] - a[0]) * (point[1] - b[1]) - (b[1] - a[1]) * (point[0] - b[0])) < .01
      && (b[0] - a[0]) * (point[0] - b[0]) + (b[1] - a[1]) * (point[1] - b[1]) >= 0) result.pop();
    result.push(point);
  }
  return result;
}
