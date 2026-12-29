import type { SceneElement } from './design';
import { endpointIds, sceneObstacles, unrelatedObstacles } from './pathObstacles';
import { crossesBox, length, pathHits, pathPoints, simplify, type Obstacle, type Point } from './pathGeometry';
import { libraryInstanceId } from '../library/catalog';
import { labelFits, type ArrowLabelLayout } from './arrowLabelRouting';
import { returnRouteCandidates, sparePortRoutes } from './returnRouting';
import { placeRouteLabel } from './routeLabelPlacement';
import { arrowWithPath, parallelRoutes, routingCandidates } from './routingCandidates';
import { connectorConflicts } from './connectorConflicts';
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
  options: { flexiblePorts?: ReadonlySet<string>; shortenDetours?:ReadonlySet<string>; avoidCrossings?:boolean } = {}): SceneElement[] {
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
    const repeats = points.some(([x,y],i) => points.slice(i+2).some(([u,v]) => Math.hypot(x-u,y-v)<1));
    const shorten = options.shortenDetours?.has(arrow.id) && points.length>2 && (repeats || originalLength>direct*1.7+80);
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
    if (options.avoidCrossings && blocked && boundStartId && boundEndId) {
      const working = scene.map(e => relocatedLabels.get(e.id) || relocatedArrows.get(e.id) || e);
      const occupied = working.filter(e => e.type === 'arrow' && e.id !== arrow.id && !e.isDeleted && e.opacity !== 0)
        .flatMap(e => { const p = pathPoints(e); return p ? [p] : []; });
      const middle = orthogonalSearch(stub(first,start),stub(last,end),[...others,...targets],maximumLength,GAP,occupied);
      if (middle) {
        const p = simplify([first,...middle,last]);
        if (p.length<=10 && length(p)<=maximumLength && allowed(p,others,targets)) paths.push(p);
      }
      const same: SceneElement[] = paths.map(p => arrowWithPath(arrow,p));
      const alternatives = options.flexiblePorts?.has(arrow.id)
        ? returnRouteCandidates(arrow,start,end,others,targets,maximumLength,96) : [];
      const routes = [...same,...alternatives].flatMap(candidate => {
        const p=pathPoints(candidate)!;
        if (length(p)>maximumLength) return [];
        const conflicts=connectorConflicts(candidate,working);
        const score=conflicts.length*1000+conflicts.reduce((n,c)=>n+Math.min(c.cost,300),0)
          +length(p)+(p.length-2)*18+(same.includes(candidate)?0:24);
        return [{candidate,score}];
      }).sort((a,b)=>a.score-b.score);
      for (const {candidate} of routes) {
        const measured=labels.length && layoutLabel!(candidate,labels[0]);
        const caption=measured && placeRouteLabel(candidate,measured,obstacles,working,{beside:true});
        if (labels.length && !caption) continue;
        relocatedArrows.set(arrow.id,candidate);
        if (caption) {
          relocatedLabels.set(caption.id,caption);
          obstacles=sceneObstacles(scene.map(e=>relocatedLabels.get(e.id)||e));
        }
        return candidate;
      }
    }
    paths.sort((a, b) => (length(a) + (a.length - 2) * 18) - (length(b) + (b.length - 2) * 18));
    for(const candidate of paths.slice(0,8)) {
      if(!blocked&&length(candidate)+(candidate.length-2)*18>=originalLength+(points.length-2)*18-32)continue;
      const changed = arrowWithPath(arrow, candidate);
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

/** Local obstacle detours can collapse separate branches onto the same contact.
 * Reduce intersecting pairs first, then shared stroke length. Re-measure every moved label. */
export function separateDraftBranches(scene: SceneElement[], flexible: ReadonlySet<string>, layout?: ArrowLabelLayout) {
  if (!flexible.size || flexible.size > 80) return scene;
  let nodes = sceneObstacles(scene);
  const byId = new Map(scene.map(e => [e.id, e]));
  let working = scene, attempts = 0;
  // Resolve conflicts by moving secondary routes first. Preserve the
  // strongest continuous stroke even when it was emitted first.
  const priority = (edge: SceneElement) => Number(edge.strokeWidth ?? 2) *
    (edge.strokeStyle === 'dashed' || edge.strokeStyle === 'dotted' ? 0.5 : 1);
  const branches = scene.filter(edge => flexible.has(edge.id)).sort((a,b) => priority(a) - priority(b));
  for (const edge of branches) {
    if (edge.type !== 'arrow' || edge.frameId || edge.locked ||
        edge.isDeleted || edge.opacity === 0 || libraryInstanceId(edge)) continue;
    const label = working.find(e => e.containerId === edge.id);
    if (label && !layout) continue;
    const path = pathPoints(edge);
    if (!path) continue;
    const current=connectorConflicts(edge,working);
    if (!current.length) continue;
    const [a, b] = endpointIds(edge);
    const start = a && byId.get(a), end = b && byId.get(b);
    const separable = (type: string) => ['rectangle', 'diamond', 'ellipse'].includes(type);
    if (!start || !end || a === b || !separable(start.type) || !separable(end.type) || start.angle || end.angle) continue;
    if (++attempts > 24) break;
    const limit = length(path) + (label ? Math.min(420, length(path)*.5 + 140) : 24);
    const others = unrelatedObstacles(edge, nodes);
    const targets = nodes.filter(n => n.id === a || n.id === b);
    const candidates = [...parallelRoutes(path).filter(p=>allowed(p,others,targets)).map(p=>arrowWithPath(edge,p)),
      ...sparePortRoutes(edge,start,end,[...others,...targets],limit),
      ...returnRouteCandidates(edge,start,end,others,targets,limit,192)]
      .sort((a,b) => {
        const x=pathPoints(a)!, y=pathPoints(b)!;
        return length(x)-length(y)+(x.length-y.length)*20;
      });
    const score = (issues:typeof current) => issues
      .reduce((sum, c) => sum + 1000 + Math.min(c.cost, 300), 0);
    const conflicts=new Set(current.map(c=>c.id));
    let best = score(current);
    let replacement: SceneElement[] | undefined;
    for (const candidate of candidates) {
      if (length(pathPoints(candidate)!) > limit) continue;
      const issues=connectorConflicts(candidate,working);
      const cost = score(issues);
      if (cost >= best || issues.some(c=>!conflicts.has(c.id))) continue;
      const measured = label && layout?.(candidate, label);
      const caption = measured && placeRouteLabel(candidate, measured, nodes, working, { beside: true });
      if (label && !caption) continue;
      replacement = working.map(e => e.id === edge.id ? candidate : caption && e.id === caption.id ? caption : e);
      best = cost;
      if (!best) break;
    }
    if (replacement) {
      working = replacement;
      nodes = sceneObstacles(working);
    }
  }
  return working;
}
