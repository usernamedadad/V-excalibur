import type { SceneElement } from './design';
import { arrowWithPath, routingCandidates } from './routingCandidates';
import { length, pathHits, type Obstacle, type Point } from './pathGeometry';

function ports(node: SceneElement): { point: Point; stub: Point }[] {
  const x = Number(node.x), y = Number(node.y), w = Number(node.width), h = Number(node.height);
  const centers: Point[] = [[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]];
  const normals: Point[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  return centers.map(([px, py], i) => ({ point: [px + normals[i][0], py + normals[i][1]],
    stub: [px + normals[i][0] * 16, py + normals[i][1] * 16] }));
}

/** Re-select ports only for colliding bound graph edges, including returns; retain subject positions,
 * relation IDs and every primitive. No diagram or material names are consulted. */
export function returnRouteCandidates(arrow: SceneElement, start: SceneElement, end: SceneElement,
  obstacles: Obstacle[], targets: Obstacle[], maximumLength: number): SceneElement[] {
  if (!arrow.startBinding || !arrow.endBinding) return [];
  const centerDistance = Math.abs(Number(start.x) + Number(start.width) / 2 - Number(end.x) - Number(end.width) / 2)
    + Math.abs(Number(start.y) + Number(start.height) / 2 - Number(end.y) - Number(end.height) / 2);
  const limit = Math.max(maximumLength, centerDistance + 160);
  const paths: Point[][] = [];
  for (const a of ports(start)) {
    for (const b of ports(end)) {
      const candidates = routingCandidates(a.point, b.point, a.stub, b.stub, [...obstacles, ...targets]);
      paths.push(...candidates.filter(points => points.length <= 6 && length(points) <= limit
        && ![...obstacles, ...targets].some(box => pathHits(points, box))));
    }
  }
  paths.sort((a, b) => length(a) + (a.length - 2) * 20 - length(b) - (b.length - 2) * 20);
  const seen = new Set<string>();
  return paths.filter(points => {
    const key = JSON.stringify(points); if (seen.has(key)) return false; seen.add(key); return true;
  }).slice(0, 24).map(points => ({ ...arrowWithPath(arrow, points),
    startBinding: { ...(arrow.startBinding as object), focus: 0, gap: 1 },
    endBinding: { ...(arrow.endBinding as object), focus: 0, gap: 1 } }));
}
