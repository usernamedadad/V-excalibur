import type { SceneElement } from './design';
import { arrowWithPath, routingCandidates } from './routingCandidates';
import { portBinding, portPoint, type FacingPort } from './facingPorts';
import { length, pathHits, simplify, type Obstacle, type Point } from './pathGeometry';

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
  obstacles: Obstacle[], targets: Obstacle[], maximumLength: number, budget = 24): SceneElement[] {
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
  }).slice(0, budget).map(points => ({ ...arrowWithPath(arrow, points),
    startBinding: { ...(arrow.startBinding as object), focus: 0, gap: 1 },
    endBinding: { ...(arrow.endBinding as object), focus: 0, gap: 1 } }));
}

// Prefer a spare third of a face to sending a line around the entire drawing.
// Only direct, L and Z routes are explored here. The regular search handles
// long returns. The SDK focus tracks a non-central contact when dragging.
export function* sparePortRoutes(edge: SceneElement, start: SceneElement, end: SceneElement,
    obstacles: Obstacle[], limit: number) {
  const faces = (node: SceneElement) => (['left','right','top','bottom'] as const).flatMap(side => {
    const vertical = side === 'left' || side === 'right';
    const low = Number(vertical ? node.y : node.x), span = Number(vertical ? node.height : node.width);
    return (node.type === 'rectangle' && span >= 64 ? [.5,.24,.76] : [.5]).map(f => ({
      node, side, low, high: low+span, coordinate:low+span*f,
    } satisfies FacingPort));
  });
  const paths: {a:FacingPort; b:FacingPort; route:Point[]; cost:number}[] = [];
  const aPorts = faces(start), bPorts = faces(end);
  for (const a of aPorts) for (const b of bPorts) {
    const p = portPoint(a), q = portPoint(b);
    const x=(p[0]+q[0])/2, y=(p[1]+q[1])/2;
    const options: Point[][] = [[p,[p[0],q[1]],q],[p,[q[0],p[1]],q],
      [p,[x,p[1]],[x,q[1]],q],[p,[p[0],y],[q[0],y],q]];
    const leaves = (face:FacingPort, from:Point, to:Point) => {
      const axis = face.side==='top'||face.side==='bottom'?1:0;
      const sign = face.side==='top'||face.side==='left'?-1:1;
      return (to[axis]-from[axis])*sign >= 12;
    };
    for (const option of options) {
      const route = simplify(option);
      if (route.length < 2 || !leaves(a,p,route[1]) || !leaves(b,q,route.at(-2)!)) continue;
      const distance = length(route);
      if (distance > limit || obstacles.some(box=>pathHits(route,box))) continue;
      paths.push({a,b,route,cost:distance+route.length*22});
    }
  }
  for (const {a,b,route} of paths.sort((x,y)=>x.cost-y.cost)) {
    yield {...arrowWithPath(edge,route), startBinding:portBinding(edge.startBinding,a),
      endBinding:portBinding(edge.endBinding,b)};
  }
}
