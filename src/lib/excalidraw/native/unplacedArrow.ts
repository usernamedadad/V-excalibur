import type { NativeSkeleton } from './protocol';
import type { SceneElement } from './design';
import { resolveConnection, type Connection } from './connection';

type Geometry = Record<string, unknown>;
type Point = [number, number];

function side(a: Point, b: Point): Connection['start']['side'] | undefined {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  if (Math.abs(dx) < .01 && Math.abs(dy) > .01) return dy > 0 ? 'bottom' : 'top';
  if (Math.abs(dy) < .01 && Math.abs(dx) > .01) return dx > 0 ? 'right' : 'left';
}

function distant(point: Point, target: Geometry) {
  const [x, y, width, height] = ['x', 'y', 'width', 'height'].map(key => Number(target[key]));
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return false;
  const dx = Math.max(x - point[0], 0, point[0] - x - width);
  const dy = Math.max(y - point[1], 0, point[1] - y - height);
  return Math.hypot(dx, dy) > 24;
}

/** A new bound elbow at the transport origin can be an unplaced relative path.
 * Recover its declared terminals and approach sides, never its invalid world bends.
 * The caller must opt in only for newly generated scenes, not existing drawings. */
export function repairUnplacedArrow(element: NativeSkeleton, targets: Map<string, Geometry>): NativeSkeleton | undefined {
  const points = element.points;
  if (element.type !== 'arrow' || element.connection || element.angle || element.groupIds?.length
    || element.x !== 0 || element.y !== 0 || !element.start || !element.end
    || element.start.id === element.end.id || !points || points.length < 3
    || points[0][0] !== 0 || points[0][1] !== 0) return;
  const start = targets.get(element.start.id), end = targets.get(element.end.id);
  const supported = (target?: Geometry) => target && !target.angle
    && ['rectangle', 'ellipse', 'diamond', 'text'].includes(String(target.type));
  if (!supported(start) || !supported(end) || !distant(points[0], start!) || !distant(points.at(-1)!, end!)) return;
  if (points.slice(1).some((point, index) => !side(points[index], point))) return;
  const startSide = side(points[0], points[1])!, endSide = side(points.at(-1)!, points.at(-2)!)!;
  const measured = [...targets.entries()].map(([id, target]) => ({ ...target, id }) as SceneElement);
  try {
    const geometry = resolveConnection(element.id, {
      start: { id: element.start.id, side: startSide }, end: { id: element.end.id, side: endSide },
    }, measured);
    return { ...element, ...geometry, width: undefined, height: undefined };
  } catch { return; } // Ambiguous/overlapping targets are not a license to invent a path.
}
