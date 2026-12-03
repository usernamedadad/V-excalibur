import type { SceneElement } from './design';
import { endpointIds } from './pathObstacles';
import { pathPoints, type Point } from './pathGeometry';
import { libraryInstanceId } from '../library/catalog';

type Side = 'top' | 'right' | 'bottom' | 'left';
export type FacingPort = { node: SceneElement; side: Side; coordinate: number; low: number; high: number };
export type PortPair = { arrow: SceneElement; start: FacingPort; end: FacingPort; axis: 0 | 1 };
const opposite: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
const center = (e: SceneElement, axis: number) => Number(e[axis === 0 ? 'x' : 'y']) + Number(e[axis === 0 ? 'width' : 'height']) / 2;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));

function port(node: SceneElement, side: Side, toward: SceneElement): FacingPort {
  const axis = side === 'top' || side === 'bottom' ? 0 : 1;
  const size = Number(node[axis === 0 ? 'width' : 'height']);
  const margin = Math.min(16, size / 4), low = Number(node[axis === 0 ? 'x' : 'y']) + margin;
  const high = low + size - margin * 2;
  return { node, side, coordinate: clamp(center(toward, axis), low, high), low, high };
}

function peerAxis(node: SceneElement, toward: SceneElement, peerIds: string[], byId: Map<string, SceneElement>): 0 | 1 | undefined {
  const peers = [...new Set(peerIds)].map(id => byId.get(id)).filter((e): e is SceneElement => !!e && e.type === 'rectangle');
  for (const axis of [1, 0] as const) {
    const direction = Math.sign(center(toward, axis) - center(node, axis));
    const band = peers.filter(e => Math.sign(center(e, axis) - center(node, axis)) === direction
      && Math.abs(center(e, axis) - center(node, axis)) > Number(node[axis === 1 ? 'height' : 'width']) / 2);
    if (band.length < 2) continue;
    const along = band.map(e => center(e, axis)), across = band.map(e => center(e, axis === 1 ? 0 : 1));
    const depth = Math.max(...along) - Math.min(...along), breadth = Math.max(...across) - Math.min(...across);
    if (breadth > Math.max(24, depth * 2)) return axis;
  }
}

/** Geometry-only proposals for independent rectangular subjects. Never infer a new relationship. */
export function facingPortPairs(scene: SceneElement[], eligible: ReadonlySet<string>): PortPair[] {
  const byId = new Map(scene.map(e => [e.id, e]));
  const peers = new Map<string, string[]>();
  for (const arrow of scene.filter(e => e.type === 'arrow' && eligible.has(e.id) && !e.isDeleted && e.opacity !== 0)) {
    const [a, b] = endpointIds(arrow); if (!a || !b || a === b) continue;
    peers.set(a, [...(peers.get(a) || []), b]); peers.set(b, [...(peers.get(b) || []), a]);
  }
  const pairs: PortPair[] = [];
  for (const arrow of scene) {
    const [a, b] = endpointIds(arrow), start = a && byId.get(a), end = b && byId.get(b);
    if (!eligible.has(arrow.id) || arrow.type !== 'arrow' || arrow.isDeleted || arrow.opacity === 0 || arrow.frameId
      || libraryInstanceId(arrow) || !pathPoints(arrow) || !start || !end || a === b
      || [start, end].some(e => e.type !== 'rectangle' || e.angle)
      || [arrow.startBinding, arrow.endBinding].some(binding => (binding as { fixedPoint?: unknown })?.fixedPoint)) continue;
    const dx = center(end, 0) - center(start, 0), dy = center(end, 1) - center(start, 1);
    const gapX = Math.abs(dx) - (Number(start.width) + Number(end.width)) / 2;
    const gapY = Math.abs(dy) - (Number(start.height) + Number(end.height)) / 2;
    if (Math.max(gapX, gapY) < 12) continue;
    const consensus = peerAxis(start, end, peers.get(start.id) || [], byId) ?? peerAxis(end, start, peers.get(end.id) || [], byId);
    const vertical = gapY >= 12 && (gapX < 12 || consensus === 1 || consensus !== 0 && Math.abs(dy) >= Math.abs(dx));
    const side: Side = vertical ? (dy > 0 ? 'bottom' : 'top') : (dx > 0 ? 'right' : 'left');
    const first = port(start, side, end), last = port(end, opposite[side], start);
    const low = Math.max(first.low, last.low), high = Math.min(first.high, last.high);
    if (low <= high) {
      const smaller = first.high - first.low <= last.high - last.low ? start : end;
      first.coordinate = last.coordinate = clamp(center(smaller, vertical ? 0 : 1), low, high);
    }
    pairs.push({ arrow, start: first, end: last, axis: vertical ? 1 : 0 });
  }
  // Parallel relations need distinct authored lanes; don't collapse them to one projected line.
  const key = (p: PortPair) => [p.start.node.id, p.end.node.id].sort().join('\0');
  const counts = new Map<string, number>();
  pairs.forEach(p => counts.set(key(p), (counts.get(key(p)) || 0) + 1));
  const independent = pairs.filter(p => counts.get(key(p)) === 1);
  const groups = new Map<string, { port: FacingPort; peer: number; id: string }[]>();
  for (const pair of independent) {
    for (const [p, other] of [[pair.start, pair.end], [pair.end, pair.start]]) {
      const id = `${p.node.id}\0${p.side}`, group = groups.get(id) || [];
      group.push({ port: p, peer: center(other.node, pair.axis === 1 ? 0 : 1), id: pair.arrow.id }); groups.set(id, group);
    }
  }
  for (const group of groups.values()) {
    group.sort((a, b) => a.peer - b.peer || a.id.localeCompare(b.id));
    const { low, high } = group[0].port, gap = Math.min(18, (high - low) / Math.max(1, group.length - 1));
    // A crowded contact is spread in peer order, keeping far-away branches from swapping lanes.
    group.forEach((item, i) => { item.port.coordinate = Math.max(item.port.coordinate, low + i * gap,
      i ? group[i - 1].port.coordinate + gap : low); });
    for (let i = group.length - 1; i >= 0; i--) group[i].port.coordinate = Math.min(group[i].port.coordinate,
      high - (group.length - 1 - i) * gap, i < group.length - 1 ? group[i + 1].port.coordinate - gap : high);
  }
  return independent;
}

export function portPoint(p: FacingPort): Point {
  const n = p.node;
  if (p.side === 'top' || p.side === 'bottom') return [p.coordinate, Number(n.y) + (p.side === 'top' ? -1 : Number(n.height) + 1)];
  return [Number(n.x) + (p.side === 'left' ? -1 : Number(n.width) + 1), p.coordinate];
}

export function portBinding(old: unknown, p: FacingPort) {
  const vertical = p.side === 'top' || p.side === 'bottom', axis = vertical ? 0 : 1;
  const offset = (p.coordinate - center(p.node, axis)) / (Number(p.node[vertical ? 'width' : 'height']) / 2);
  const focus = offset * (p.side === 'bottom' || p.side === 'left' ? -1 : 1);
  return { ...(old as object), focus, gap: 1 };
}
