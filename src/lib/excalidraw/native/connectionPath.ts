import {NativeSceneFailure} from './failure';

type Point = [number, number];
export type EndpointBox = { x: number; y: number; right: number; bottom: number };

function crosses(a: Point, b: Point, box: EndpointBox) {
  const epsilon = .01;
  if (Math.abs(a[0] - b[0]) < epsilon) return a[0] > box.x + epsilon && a[0] < box.right - epsilon
    && Math.max(a[1], b[1]) > box.y + epsilon && Math.min(a[1], b[1]) < box.bottom - epsilon;
  return a[1] > box.y + epsilon && a[1] < box.bottom - epsilon
    && Math.max(a[0], b[0]) > box.x + epsilon && Math.min(a[0], b[0]) < box.right - epsilon;
}

/** Select a short orthogonal approach that stays outside both endpoint subjects.
 * This does not invent relationships, move nodes, or search unrelated regions. */
export function endpointSafePath(a: Point, b: Point, boxes: EndpointBox[],join:{previous?:Point;next?:Point}={}): Point[] {
  const left = Math.min(...boxes.map(box => box.x)) - 24;
  const right = Math.max(...boxes.map(box => box.right)) + 24;
  const top = Math.min(...boxes.map(box => box.y)) - 24;
  const bottom = Math.max(...boxes.map(box => box.bottom)) + 24;
  // Diagonally placed subjects may overlap on one axis while leaving a clear
  // gap on the other. Their declared ports can need two bends through that gap;
  // routing only around the combined outer bounds incorrectly rejects them.
  const xGaps = boxes.flatMap(first => boxes.filter(second => second.x > first.right)
    .map(second => (first.right + second.x) / 2));
  const yGaps = boxes.flatMap(first => boxes.filter(second => second.y > first.bottom)
    .map(second => (first.bottom + second.y) / 2));
  const candidates: Point[][] = [
    [a, [a[0], b[1]], b], [a, [b[0], a[1]], b],
    ...[left, right, ...xGaps].map(x => [a, [x, a[1]], [x, b[1]], b] as Point[]),
    ...[top, bottom, ...yGaps].map(y => [a, [a[0], y], [b[0], y], b] as Point[]),
  ];
  const length = (path: Point[]) => path.slice(1).reduce((sum, point, index) =>
    sum + Math.abs(point[0] - path[index][0]) + Math.abs(point[1] - path[index][1]), 0);
  const reverses=(path:Point[])=>{
    const points=[...(join.previous?[join.previous]:[]),...path,...(join.next?[join.next]:[])]
      .filter((p,i,all)=>!i||Math.hypot(p[0]-all[i-1][0],p[1]-all[i-1][1])>.01);
    return points.slice(2).some((p,i)=>{
      const a=points[i],b=points[i+1],u=[b[0]-a[0],b[1]-a[1]],v=[p[0]-b[0],p[1]-b[1]];
      return Math.abs(u[0]*v[1]-u[1]*v[0])<.01&&u[0]*v[0]+u[1]*v[1]<0;
    });
  };
  const valid = candidates.filter(path => !reverses(path)&&path.slice(1).every((point, index) =>
    boxes.every(box => !crosses(path[index], point, box))));
  valid.sort((first, second) => length(first) - length(second));
  if (!valid.length) {
    const reason='连线端点没有可用的外侧空间，请分开重叠的主体或声明外侧通道';
    throw new NativeSceneFailure(reason,{stage:'render',code:'connector-no-corridor',reason});
  }
  return valid[0];
}
