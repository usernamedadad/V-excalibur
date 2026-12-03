import { simplify, type Obstacle, type Point } from './pathGeometry';

export function routingCandidates(start: Point, end: Point, a: Point, b: Point, obstacles: Obstacle[], gap = 12): Point[][] {
  const middle: Point[][] = [[a, [a[0], b[1]], b], [a, [b[0], a[1]], b]];
  for (const axis of [0, 1] as const) {
    const values = obstacles.flatMap(box => axis === 0 ? [box.x - gap, box.right + gap] : [box.y - gap, box.bottom + gap]);
    const center = (a[axis] + b[axis]) / 2;
    const coordinates = [...new Set([center, ...values])].sort((x, y) => Math.abs(x - center) - Math.abs(y - center)).slice(0, 32);
    for (const coordinate of coordinates) middle.push(axis === 0
      ? [a, [coordinate, a[1]], [coordinate, b[1]], b]
      : [a, [a[0], coordinate], [b[0], coordinate], b]);
  }
  return middle.map(points => simplify([start, ...points, end]));
}

export function arrowWithPath(arrow: import('./design').SceneElement, points: Point[]) {
  const [x, y] = points[0], path = points.map(([px, py]): Point => [px - x, py - y]);
  return { ...arrow, x, y, points: path, width: Math.max(...path.map(p => p[0])) - Math.min(...path.map(p => p[0])),
    height: Math.max(...path.map(p => p[1])) - Math.min(...path.map(p => p[1])) };
}
