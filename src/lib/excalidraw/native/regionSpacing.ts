import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { overviewRegions, regionAdjacency } from './regionTopology';
import { preservesExactRelations } from './regionRelations';
import { libraryInstanceId } from '../library/catalog';
import { endpointIds } from './pathObstacles';

type Measure = (element: SceneElement) => readonly number[];

/** Keep independently connected cards clear of the vertical edges of declared
 * layered scopes. A scope's own children and the internal card layout move
 * together through their existing paths. */
export function separateRegionSideCards(scene: SceneElement[], changes: readonly NativeSkeleton[], measure: Measure) {
  const regions = overviewRegions([...changes] as SceneElement[]).filter(region => region.children.length);
  const widest = Math.max(0, ...regions.map(region => region.width));
  const bands = regions.filter(region => region.width >= widest * .6);
  if (bands.length < 3) return scene;
  const memberships = new Map(changes.filter(e => e.children?.length).map(e => [e.id, e.children!]));
  const inside = descendants(bands.map(band => band.id), memberships);
  const connected = new Set(changes.flatMap(e => e.connection ? [e.connection.start.id, e.connection.end.id]
    : e.type === 'arrow' ? [e.start?.id, e.end?.id] : []));
  let result = scene;
  const overlap = (a: readonly number[], b: readonly number[]) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  for (const card of changes.filter(e => e.type === 'rectangle' && !e.angle && connected.has(e.id)
    && !inside.has(e.id) && (e.label || e.children?.length))) {
    const element = result.find(e => e.id === card.id);
    if (!element || Number(element.width) >= widest * .45) continue;
    const box = measure(element);
    const crossed = bands.flatMap(band => {
      const owner = result.find(e => e.id === band.id);
      if (!owner) return [];
      const bounds = measure(owner);
      return overlap(box, bounds) ? [bounds] : [];
    });
    if (!crossed.length) continue;
    const left = Math.min(...crossed.map(bounds => bounds[0])), right = Math.max(...crossed.map(bounds => bounds[2]));
    const dx = box[0] < left && box[2] < right ? left - box[2] - 24 : box[2] > right && box[0] > left ? right - box[0] + 24 : 0;
    if (!dx) continue;
    const owned = descendants([card.id], memberships);
    const moves = (e: SceneElement) => {
      const instance = libraryInstanceId(e);
      if (instance && owned.has(instance)) return true;
      if (e.type === 'arrow') return owned.has(e.id) && endpointIds(e).every(id => !id || owned.has(id));
      return owned.has(e.id) || owned.has(String(e.containerId || ''));
    };
    const candidate = [box[0] + dx, box[1], box[2] + dx, box[3]];
    const blocked = result.some(e => {
      if (moves(e) || e.isDeleted || e.opacity === 0 || !['rectangle', 'text', 'ellipse', 'diamond', 'image'].includes(e.type)) return false;
      const bounds = measure(e);
      const enclosing = bounds[0] <= box[0] && bounds[2] >= box[2] && bounds[1] <= box[1] && bounds[3] >= box[3];
      return !enclosing && overlap(candidate, bounds);
    });
    if (!blocked) result = result.map(e => moves(e) ? { ...e, x: Number(e.x) + dx } : e);
  }
  return result;
}

/** Reserve a small gap for ALREADY declared adjacent-region arrows in a new
 * overview. No new relationships, no inferred tiers, no formal-diagram reflow. */
export function spaceConnectedRegions(scene: SceneElement[], changes: readonly NativeSkeleton[], measure: Measure, title: string) {
  if (preservesExactRelations(title)) return scene;
  const regions = overviewRegions([...changes] as SceneElement[]);
  if (!regions.length) return scene;
  const ids = new Set(regions.map(region => region.id));
  const memberships = new Map(changes.filter(element => element.children?.length).map(element => [element.id, element.children!]));
  const pairs = changes.flatMap(element => {
    const connection = element.connection;
    if (!connection || !ids.has(connection.start.id) || !ids.has(connection.end.id)) return [];
    const a = regions.find(region => region.id === connection.start.id)!, b = regions.find(region => region.id === connection.end.id)!;
    const facing = regionAdjacency(a, b, regions);
    if (!facing) return [];
    const axis = facing.start === 'top' || facing.start === 'bottom' ? 1 : 0;
    const first = axis ? a.y < b.y : a.x < b.x;
    return [{ before: first ? a.id : b.id, after: first ? b.id : a.id, axis }];
  });
  let result = scene;
  for (const pair of pairs) {
    const byId = new Map(result.map(element => [element.id, element]));
    const a = byId.get(pair.before), b = byId.get(pair.after);
    if (!a || !b) continue;
    const before = measure(a), after = measure(b), gap = after[pair.axis] - before[pair.axis + 2];
    // Large overlaps need a composition decision, not an unbounded push.
    if (gap >= 32 || gap < -48) continue;
    const delta = 32 - gap, threshold = after[pair.axis];
    const roots = regions.filter(region => {
      const item = byId.get(region.id);
      return item && measure(item)[pair.axis] >= threshold - 1;
    });
    const moving = descendants(roots.map(region => region.id), memberships);
    const stationary = descendants(regions.filter(region => !roots.some(root => root.id === region.id)).map(region => region.id), memberships);
    result = result.map(element => {
      if (element.type === 'arrow' || stationary.has(element.id)) return element;
      const owner = String(element.containerId || libraryInstanceId(element) || element.frameId || '');
      if (stationary.has(owner)) return element;
      const inScope = moving.has(element.id) || moving.has(owner) || Number(pair.axis ? element.y : element.x) >= threshold;
      if (!inScope) return element;
      return pair.axis ? { ...element, y: Number(element.y) + delta } : { ...element, x: Number(element.x) + delta };
    });
  }
  return result;
}

function descendants(roots: string[], memberships: Map<string, string[]>) {
  const found = new Set<string>(), pending = [...roots];
  while (pending.length && found.size <= 2000) {
    const id = pending.pop()!;
    if (found.has(id)) continue;
    found.add(id); pending.push(...(memberships.get(id) || []));
  }
  return found;
}
