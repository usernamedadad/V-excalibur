import type { NativeSkeleton } from "./protocol";
import { lifelineContacts } from './lifelineContacts';
import { repairUnplacedArrow } from './unplacedArrow';

type Geometry = Record<string, unknown>;
type Point = [number, number];
const rotate = ([x, y]: Point, angle: number): Point => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];

function outline(target: Geometry, toward: Point): Point {
  const width = Number(target.width), height = Number(target.height);
  if (!(width > 0 && height > 0)) throw new Error("绑定目标缺少有效尺寸");
  const cx = Number(target.x) + width / 2, cy = Number(target.y) + height / 2;
  const angle = Number(target.angle || 0);
  let [dx, dy] = rotate([toward[0] - cx, toward[1] - cy], -angle);
  if (Math.hypot(dx, dy) < 1e-6) { dx = 1; dy = 0; }
  const rx = width / 2, ry = height / 2;
  const divisor = target.type === "ellipse" ? Math.hypot(dx / rx, dy / ry)
    : target.type === "diamond" ? Math.abs(dx / rx) + Math.abs(dy / ry)
      : Math.max(Math.abs(dx / rx), Math.abs(dy / ry));
  const [ox, oy] = rotate([dx / divisor, dy / divisor], angle);
  return [cx + ox, cy + oy];
}

function inside(target: Geometry, point: Point): boolean {
  const center: Point = [Number(target.x) + Number(target.width) / 2, Number(target.y) + Number(target.height) / 2];
  const boundary = outline(target, point);
  return Math.hypot(point[0] - center[0], point[1] - center[1]) + 1e-6
    < Math.hypot(boundary[0] - center[0], boundary[1] - center[1]);
}

/** Keep the exterior approach; do not leave a redundant hook inside a bound node. */
function trimInteriorApproach(world: Point[], atStart: boolean, target: Geometry) {
  const endpoint = atStart ? 0 : world.length - 1, direction = atStart ? 1 : -1;
  let cursor = endpoint + direction;
  while (cursor > 0 && cursor < world.length - 1 && inside(target, world[cursor])) cursor += direction;
  const count = Math.abs(cursor - endpoint) - 1;
  const boundary = outline(target, world[cursor]);
  const offBoundary = Math.hypot(world[cursor][0] - boundary[0], world[cursor][1] - boundary[1]) > 1e-6;
  // A connector wholly inside a containing region has no exterior approach to infer.
  if (count > 0 && offBoundary && !inside(target, world[cursor])) world.splice(atStart ? 1 : cursor + 1, count);
}

/** Correct only contradictory bound endpoints; do not route, move cards or remove edges. */
export function reconcileEndpoints(element: NativeSkeleton, targets: Map<string, Geometry>, repairUnplaced = false): NativeSkeleton {
  if (repairUnplaced) element = repairUnplacedArrow(element, targets) ?? element;
  element = lifelineContacts(element, targets);
  if (element.connection) return element; // Compiled separately after subject measurement.
  if (!["arrow", "line"].includes(element.type) || (!element.start && !element.end)) return element;
  const points: Point[] = (element.points ?? [[0, 0], [element.width ?? 0, element.height ?? 0]]).map(point => [...point]);
  const xs = points.map(point => point[0]), ys = points.map(point => point[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const world = points.map(([x, y]): Point => {
    const [rx, ry] = rotate([x - cx, y - cy], element.angle ?? 0);
    return [element.x + cx + rx, element.y + cy + ry];
  });
  let changed = false;
  for (const field of ["start", "end"] as const) {
    const reference = element[field];
    if (!reference) continue;
    const target = targets.get(reference.id);
    if (!target) continue; // Streaming references are checked by NativeDesign.
    if (target.type === 'line' || target.type === 'image') continue; // Positional contact; the SDK cannot bind these skeleton targets.
    let index = field === "start" ? 0 : world.length - 1;
    const boundary = outline(target, world[index]);
    if (Math.hypot(boundary[0] - world[index][0], boundary[1] - world[index][1]) <= 12) continue;
    if (element.angle) throw new Error(`旋转连线 ${element.id} 的路径与绑定端点不一致`);
    if (element.type === "arrow" && inside(target, world[index])) trimInteriorApproach(world, field === "start", target);
    index = field === "start" ? 0 : world.length - 1;
    const neighbour = world[index === 0 ? 1 : index - 1];
    const corrected = outline(target, neighbour);
    world[index] = corrected;
    changed = true;
  }
  if (!changed) return element;
  // Normalize the origin while retaining the exterior absolute waypoints.
  const [x, y] = world[0];
  return { ...element, x, y, points: world.map(([px, py]): Point => [px - x, py - y]) };
}
