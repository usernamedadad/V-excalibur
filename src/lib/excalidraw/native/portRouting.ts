import type { SceneElement } from './design';
import type { ArrowLabelLayout } from './arrowLabelRouting';
import { facingPortPairs, portBinding, portPoint, type PortPair } from './facingPorts';
import { connectorConflicts } from './connectorConflicts';
import { sceneObstacles, unrelatedObstacles } from './pathObstacles';
import { length, pathHits, pathPoints, simplify, type Point, type Obstacle } from './pathGeometry';
import { arrowWithPath } from './routingCandidates';
import { placeRouteLabel } from './routeLabelPlacement';
import type {Connection} from './connection';

function obstructionCount(arrow:SceneElement,scene:SceneElement[]){
  const points=pathPoints(arrow);
  return points?unrelatedObstacles(arrow,sceneObstacles(scene)).filter(box=>pathHits(points,box)).length:0;
}

function candidates(pair: PortPair): SceneElement[] {
  const a = portPoint(pair.start), b = portPoint(pair.end), axis = pair.axis;
  return [.5, .3, .7, .15, .85].map(fraction => {
    const coordinate = a[axis] + (b[axis] - a[axis]) * fraction;
    const first: Point = [...a], last: Point = [...b]; first[axis] = last[axis] = coordinate;
    return { ...arrowWithPath(pair.arrow, simplify([a, first, last, b])),
      startBinding: portBinding(pair.arrow.startBinding, pair.start), endBinding: portBinding(pair.arrow.endBinding, pair.end) };
  });
}

function coordinateNetwork(scene: SceneElement[], pairs: PortPair[],layoutLabel?:ArrowLabelLayout): SceneElement[] {
  let obstacles = sceneObstacles(scene);
  const proposed = new Map<string, SceneElement>(),labels=new Map<string,SceneElement>();
  const peers = new Map<string, number>();
  pairs.forEach(p => [p.start, p.end].forEach(port => peers.set(port.node.id, (peers.get(port.node.id) || 0) + 1)));
  for (const pair of pairs) {
    const owned=scene.filter(e=>e.containerId===pair.arrow.id);
    if(owned.length&&(!layoutLabel||owned.length!==1||owned[0].type!=='text'))continue;
    const a = portPoint(pair.start), b = portPoint(pair.end), axis = pair.axis, cross = axis === 1 ? 0 : 1;
    const span = Math.max(Number(pair.start.node[cross === 0 ? 'width' : 'height']), Number(pair.end.node[cross === 0 ? 'width' : 'height']));
    const skew = Math.min(1, Math.abs(a[cross] - b[cross]) / span);
    const nearStart = (peers.get(pair.start.node.id) || 0) >= (peers.get(pair.end.node.id) || 0);
    const coordinate = a[axis] + (b[axis] - a[axis]) * (.5 + (nearStart ? -.3 : .3) * skew);
    const first: Point = [...a], last: Point = [...b]; first[axis] = last[axis] = coordinate;
    const points = simplify([a, first, last, b]);
    const candidate = { ...arrowWithPath(pair.arrow, points), startBinding: portBinding(pair.arrow.startBinding, pair.start),
      endBinding: portBinding(pair.arrow.endBinding, pair.end) };
    const own = [pair.start.node, pair.end.node].map(node => ({ id: node.id, element: node, kind: 'node' as const,
      x: Number(node.x), y: Number(node.y), right: Number(node.x) + Number(node.width), bottom: Number(node.y) + Number(node.height) }));
    if (length(points) > length(pathPoints(pair.arrow)!) + 24
      || [...unrelatedObstacles(pair.arrow, obstacles), ...own].some(o => pathHits(points, o))) continue;
    const measured=owned.length?layoutLabel!(candidate,owned[0]):undefined;
    const working=scene.map(element=>proposed.get(element.id)||labels.get(element.id)||element);
    const label=measured&&placeRouteLabel(candidate,measured,obstacles,working,{beside:true});
    if(owned.length&&!label)continue;
    proposed.set(candidate.id, candidate);
    if(label){labels.set(label.id,label);obstacles=sceneObstacles(scene.map(element=>labels.get(element.id)||element));}
  }
  const result = scene.map(e => proposed.get(e.id) || labels.get(e.id) || e);
  const clearer=scene.some(e=>e.type==='arrow'&&obstructionCount(e,scene)>obstructionCount(result.find(n=>n.id===e.id)!,result));
  let improvement = 0;
  for (const arrow of scene.filter(e => e.type === 'arrow' && pathPoints(e))) {
    const before = new Map(connectorConflicts(arrow, scene).map(c => [c.id, c.cost]));
    const next = result.find(e => e.id === arrow.id)!;
    const after = connectorConflicts(next, result);
    if (!clearer&&after.some(c => c.cost > (before.get(c.id) || 0) + .01)) return scene;
    improvement += (obstructionCount(arrow,scene)-obstructionCount(next,result))*10000+pathCost(arrow) - pathCost(next)
      + [...before.values()].reduce((n, c) => n + c, 0) - after.reduce((n, c) => n + c.cost, 0);
  }
  return improvement > 8 ? result : scene;
}

const pathCost = (e: SceneElement) => {
  const points = pathPoints(e)!; return length(points) + (points.length - 2) * 18;
};

/** Coordinate facing ports without moving subjects. Only strictly better, obstruction-free routes
 * are accepted. Clear paths retain the no-new-conflict rule; an obstructed path may
 * trade a crossing for clearing a subject. Explicit lanes stay out of eligible. */
export function coordinateNativePorts(scene: SceneElement[], eligible: ReadonlySet<string>, layoutLabel?: ArrowLabelLayout,
  constraints:ReadonlyMap<string,Connection>=new Map()): SceneElement[] {
  if (!eligible.size) return scene;
  const pairs = facingPortPairs(scene, eligible).filter(pair=>{
    const connection=constraints.get(pair.arrow.id);
    const matches=(value:Connection['start']|undefined,side:string)=>!value?.side||value.side==='auto'||value.side===side;
    return matches(connection?.start,pair.start.side)&&matches(connection?.end,pair.end.side);
  }).sort((a, b) => a.arrow.id.localeCompare(b.arrow.id));
  // Evaluate shared contacts together first: repairing one edge at a time can
  // deadlock against the still-crowded, unmodified neighbouring edges.
  let working = coordinateNetwork(scene, pairs.slice(0, 80),layoutLabel);
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const pair of pairs.slice(0, 80)) {
      const original = working.find(e => e.id === pair.arrow.id)!;
      const labels = working.filter(e => e.containerId === original.id);
      if (labels.length && (!layoutLabel || labels.length !== 1 || labels[0].type !== 'text')) continue;
      const obstacles = sceneObstacles(working), others = unrelatedObstacles(original, obstacles);
      // A functional card may also contain icons/subcards; it still has a solid
      // endpoint outline even if scene obstacle detection classified its fill as a region.
      const targets: Obstacle[] = [pair.start.node, pair.end.node].map(node => ({ id: node.id, element: node,
        kind: 'node', x: Number(node.x), y: Number(node.y), right: Number(node.x) + Number(node.width), bottom: Number(node.y) + Number(node.height) }));
      const beforeConflicts = new Map(connectorConflicts(original, working).map(c => [c.id, c.cost]));
      const blocked=obstructionCount(original,working);
      let best = original, bestLabel: SceneElement | undefined;
      let cost = blocked*10000+pathCost(original) + [...beforeConflicts.values()].reduce((n, c) => n + c * 2, 0);
      for (const candidate of candidates(pair)) {
        const points = pathPoints(candidate)!;
        if (length(points) > length(pathPoints(original)!) + 24 || [...others, ...targets].some(o => pathHits(points, o))) continue;
        const conflicts = connectorConflicts(candidate, working);
        if (!blocked&&conflicts.some(c => c.cost > (beforeConflicts.get(c.id) || 0) + .01)) continue;
        const nextCost = pathCost(candidate) + conflicts.reduce((n, c) => n + c.cost * 2, 0);
        if (nextCost >= cost - 8) continue;
        const measured = labels.length ? layoutLabel!(candidate, labels[0]) : undefined;
        const label = measured && placeRouteLabel(candidate, measured, obstacles, working, { beside: true });
        if (labels.length && !label) continue;
        best = candidate; bestLabel = label; cost = nextCost;
      }
      if (best === original) continue;
      working = working.map(e => e.id === best.id ? best : bestLabel?.id === e.id ? bestLabel : e);
      changed = true;
    }
    if (!changed) break;
  }
  return working;
}
