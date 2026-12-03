import type { SceneElement } from './design';
import { endpointIds, sceneObstacles, unrelatedObstacles } from './pathObstacles';
import { crossesBox, length, pathHits, pathPoints, type Obstacle, type Point } from './pathGeometry';
import { libraryInstanceId } from '../library/catalog';
import { labelFits, type ArrowLabelLayout } from './arrowLabelRouting';
import { returnRouteCandidates } from './returnRouting';
import { placeRouteLabel } from './routeLabelPlacement';
import { routingCandidates } from './routingCandidates';
import {orthogonalSearch} from './orthogonalSearch';

const GAP = 10;
const TERMINAL_TOLERANCE = 12;

function inferredTerminal(point: Point, obstacles: Obstacle[]): string | undefined {
  const matches = obstacles.filter(obstacle => obstacle.kind === 'node'
    && obstacle.element.type === 'rectangle'
    && !obstacle.element.angle).map(obstacle => {
    const nearestX = Math.max(obstacle.x, Math.min(point[0], obstacle.right));
    const nearestY = Math.max(obstacle.y, Math.min(point[1], obstacle.bottom));
    const outside = Math.hypot(point[0] - nearestX, point[1] - nearestY);
    const inside = point[0] >= obstacle.x && point[0] <= obstacle.right
      && point[1] >= obstacle.y && point[1] <= obstacle.bottom
      ? Math.min(point[0] - obstacle.x, obstacle.right - point[0], point[1] - obstacle.y, obstacle.bottom - point[1]) : 0;
    return { id: obstacle.id, distance: outside + inside };
  }).filter(match => match.distance <= TERMINAL_TOLERANCE)
    .sort((a, b) => a.distance - b.distance);
  return matches.length && (!matches[1] || matches[1].distance - matches[0].distance > 3) ? matches[0].id : undefined;
}

function stub(point: Point, target: SceneElement): Point {
  const dx = (point[0] - Number(target.x) - Number(target.width) / 2) / Number(target.width);
  const dy = (point[1] - Number(target.y) - Number(target.height) / 2) / Number(target.height);
  return Math.abs(dx) >= Math.abs(dy) ? [point[0] + Math.sign(dx) * GAP, point[1]] : [point[0], point[1] + Math.sign(dy) * GAP];
}

function allowed(points: Point[], obstacles: Obstacle[], targets: Obstacle[]) {
  if (targets.some(target => pathHits(points, target))) return false;
  return !obstacles.some(box => points.slice(1).some((point, index) => crossesBox(points[index], point,
    { x: box.x - 5, y: box.y - 5, right: box.right + 5, bottom: box.bottom + 5 })));
}

/** Final bounded repair. Optional official layout moves an owned label with its arrow. */
export function routeNativeArrows(scene: SceneElement[], eligible: ReadonlySet<string>, layoutLabel?: ArrowLabelLayout,
  options: { flexiblePorts?: ReadonlySet<string>; shortenDetours?:ReadonlySet<string> } = {}): SceneElement[] {
  if (!eligible.size) return scene;
  const byId = new Map(scene.map(element => [element.id, element]));
  let obstacles = sceneObstacles(scene);
  const relocatedLabels = new Map<string, SceneElement>();
  const relocatedArrows = new Map<string, SceneElement>();
  let attempted = 0;
  const routed = scene.map(arrow => {
    if (arrow.type !== 'arrow' || !eligible.has(arrow.id) || arrow.isDeleted || arrow.opacity === 0 || arrow.frameId || libraryInstanceId(arrow)) return arrow;
    const points = pathPoints(arrow);
    const [boundStartId, boundEndId] = endpointIds(arrow);
    const inferBoth = !boundStartId && !boundEndId;
    const startId = boundStartId || (inferBoth && points && inferredTerminal(points[0], obstacles));
    const endId = boundEndId || (inferBoth && points && inferredTerminal(points.at(-1)!, obstacles));
    const start = startId && byId.get(startId), end = endId && byId.get(endId);
    const labels=scene.filter(element=>element.containerId===arrow.id);
    // A deliberately free end, lifeline or owned label retains its positional meaning.
    if (!points || !start || !end || startId === endId || !['rectangle', 'ellipse', 'diamond'].includes(start.type)
      || !['rectangle', 'ellipse', 'diamond'].includes(end.type) || start.angle || end.angle
      || (labels.length&&(!layoutLabel||labels.length!==1||labels[0].type!=='text'||!boundStartId||!boundEndId))
      || ++attempted > 80) return arrow;
    const others = unrelatedObstacles(arrow, obstacles).filter(obstacle => obstacle.id !== startId && obstacle.id !== endId
      && obstacle.element.containerId !== startId && obstacle.element.containerId !== endId);
    const blocked=others.some(obstacle => pathHits(points, obstacle));
    const originalLength=length(points),direct=Math.hypot(points.at(-1)![0]-points[0][0],points.at(-1)![1]-points[0][1]);
    const shorten=options.shortenDetours?.has(arrow.id)&&points.length>2&&originalLength>direct*1.7+80;
    if(!blocked&&!shorten)return arrow;
    const maximumLength=blocked?originalLength*1.65+40:originalLength-32;
    const first = points[0], last = points.at(-1)!;
    const targets = obstacles.filter(obstacle => obstacle.id === startId || obstacle.id === endId);
    const nearby = others.filter(box => box.right >= Math.min(first[0], last[0]) - maximumLength / 2
      && box.x <= Math.max(first[0], last[0]) + maximumLength / 2
      && box.bottom >= Math.min(first[1], last[1]) - maximumLength / 2
      && box.y <= Math.max(first[1], last[1]) + maximumLength / 2);
    const paths = routingCandidates(first, last, stub(first, start), stub(last, end), nearby, GAP)
      .filter(path => path.length <= 6 && length(path) <= maximumLength && allowed(path, others, targets));
    if(!paths.length){
      const route=orthogonalSearch(stub(first,start),stub(last,end),[...others,...targets],maximumLength,GAP);
      const path=route&&[first,...route,last];
      if(path&&path.length<=12&&allowed(path,others,targets))paths.push(path);
    }
    paths.sort((a, b) => (length(a) + (a.length - 2) * 18) - (length(b) + (b.length - 2) * 18));
    for(const candidate of paths.slice(0,8)) {
      if(!blocked&&length(candidate)+(candidate.length-2)*18>=originalLength+(points.length-2)*18-32)continue;
      const path=candidate.map(([x,y]):Point=>[x-Number(arrow.x),y-Number(arrow.y)]);
      const changed={...arrow,points:path,width:Math.max(...path.map(point=>point[0]))-Math.min(...path.map(point=>point[0])),
        height:Math.max(...path.map(point=>point[1]))-Math.min(...path.map(point=>point[1]))};
      if(!labels.length)return changed;
      const label=layoutLabel!(changed,relocatedLabels.get(labels[0].id)||labels[0]);
      if(!label||!labelFits(label,obstacles))continue;
      relocatedLabels.set(label.id,label);
      obstacles=sceneObstacles(scene.map(element=>relocatedLabels.get(element.id)||element));
      return changed;
    }
    if (options.flexiblePorts?.has(arrow.id) && boundStartId && boundEndId) {
      const working = scene.map(element => relocatedLabels.get(element.id) || relocatedArrows.get(element.id) || element);
      const repairs = returnRouteCandidates(arrow, start, end, others, targets, maximumLength);
      for (const changed of repairs) {
        if (!labels.length) { relocatedArrows.set(arrow.id, changed); return changed; }
        const measured = layoutLabel!(changed, labels[0]); if (!measured) continue;
        const label = placeRouteLabel(changed, measured, obstacles, working, { beside: true }); if (!label) continue;
        relocatedLabels.set(label.id, label); relocatedArrows.set(arrow.id, changed);
        obstacles = sceneObstacles(scene.map(element => relocatedLabels.get(element.id) || element));
        return changed;
      }
    }
    return arrow;
  });
  return routed.map(element=>relocatedLabels.get(element.id)||element);
}
