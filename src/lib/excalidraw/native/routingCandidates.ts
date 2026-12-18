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

/** Shift a middle run between two elbows without changing either contact,
 * reversing a bend or introducing extra turns. Caller checks clearance. */
export function parallelRoutes(path:Point[]):Point[][]{
  const results:Point[][]=[];
  for(let i=1;i+2<path.length;i++){
    const [prev,a,b,next]=path.slice(i-1,i+3);
    const axis=a[0]===b[0]?0:a[1]===b[1]?1:undefined;
    if(axis===undefined || Math.abs(a[1-axis]-b[1-axis])<32 ||
      prev[1-axis]!==a[1-axis] || next[1-axis]!==b[1-axis])continue;
    for(const delta of [-12,12,-24,24,-36,36]){
      const at=a[axis]+delta;
      if([prev,next].some(p=>Math.abs(at-p[axis])<10 || (at-p[axis])*(a[axis]-p[axis])<=0))continue;
      const pair:Point[]=[[...a],[...b]];
      pair[0][axis]=pair[1][axis]=at;
      results.push([...path.slice(0,i),...pair,...path.slice(i+2)]);
    }
  }
  return results;
}
