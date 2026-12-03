import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { libraryInstanceId } from '../library/catalog';
import { endpointIds } from './pathObstacles';
import { inferredSharedPorts } from './inferredSharedPorts';
import { layoutRegionContentRows } from './regionContentRows';
import {connectionSide} from './connection';
import { reserveAuthoredCardSpace } from './authoredCardSpace';
import { reserveRegionRowSpace } from './regionRowSpace';

type Bounds = readonly number[];
type Measure = (element: SceneElement) => Bounds;
const intersects = (a: Bounds, b: Bounds) => a[0] < b[2] - 1 && a[2] > b[0] + 1 && a[1] < b[3] - 1 && a[3] > b[1] + 1;
const contains = (a: Bounds, b: Bounds) => a[0] <= b[0] + 1 && a[1] <= b[1] + 1 && a[2] >= b[2] - 1 && a[3] >= b[3] - 1;

function updateBox(scene: SceneElement[], id: string, box: Bounds): SceneElement[] {
  const original = scene.find(element => element.id === id)!;
  const dx = box[0] - Number(original.x), dy = box[1] - Number(original.y);
  const dw = box[2] - box[0] - Number(original.width), dh = box[3] - box[1] - Number(original.height);
  if ([dx, dy, dw, dh].every(value => Math.abs(value) < .01)) return scene;
  return scene.map(element => {
    if (element.id === id) return { ...element, x: box[0], y: box[1], width: box[2] - box[0], height: box[3] - box[1] };
    if (element.type !== 'text' || element.containerId !== id) return element;
    const horizontal = element.textAlign === 'left' ? 0 : element.textAlign === 'right' ? 1 : .5;
    const vertical = element.verticalAlign === 'top' ? 0 : element.verticalAlign === 'bottom' ? 1 : .5;
    return { ...element, x: Number(element.x) + dx + dw * horizontal, y: Number(element.y) + dy + dh * vertical };
  });
}

/** Honor declared shared ports before either relation selection or SDK layout. */
export function fitSharedPortLayout(scene: SceneElement[], changes: readonly NativeSkeleton[], measure: Measure): SceneElement[] {
  let result = scene;
  for (const declared of changes.filter(element => element.type === 'rectangle' && !element.angle && !element.contentSlots && !element.contentLayout)) {
    const portLayout = declared.portLayout ?? inferredSharedPorts(declared, changes);
    if (!portLayout) continue;
    const node = result.find(element => element.id === declared.id);
    if (!node) continue;
    const horizontal = portLayout === 'row', axis = horizontal ? 0 : 1;
    const sides = horizontal ? ['top', 'bottom'] : ['left', 'right'];
    const peers = new Set<string>();
    changes.forEach(element => {
      const c = element.connection;
      if (!c) return;
      const port=c.start.id===node.id?c.start:c.end.id===node.id?c.end:undefined;
      const other=c.start.id===node.id?c.end:c.start,peer=result.find(item=>item.id===other.id);
      if(port&&peer&&sides.includes(connectionSide(port,node,peer))&&sides.includes(connectionSide(other,peer,node)))peers.add(peer.id);
    });
    const centers = [...peers].flatMap(id => {
      const peer = result.find(element => element.id === id);
      if (!peer) return [];
      const b = measure(peer);
      return [(b[axis] + b[axis + 2]) / 2];
    });
    if (centers.length < 2) continue;
    const before = measure(node), center = (before[axis] + before[axis + 2]) / 2;
    const radius = Math.max((before[axis + 2] - before[axis]) / 2, ...centers.map(value => Math.abs(value - center) + 24));
    const box = [...before]; box[axis] = center - radius; box[axis + 2] = center + radius;
    const blocked = result.some(element => {
      if (element.id === node.id || element.containerId === node.id || element.isDeleted || element.opacity === 0
        || !['rectangle', 'diamond', 'ellipse', 'text', 'image'].includes(element.type)) return false;
      const other = measure(element);
      return !contains(before, other) && !contains(other, before) && intersects(box, other);
    });
    if (!blocked) result = updateBox(result, node.id, box);
  }
  return result;
}

/** Honor only declared topology and containment in a NEW scene. No subject names,
 * business templates, inferred call edges or replacement assets are involved. */
export function fitNativeLayout(scene: SceneElement[], changes: readonly NativeSkeleton[], measure: Measure): SceneElement[] {
  let result = fitSharedPortLayout(layoutRegionContentRows(reserveAuthoredCardSpace(scene, changes, measure), changes, measure), changes, measure);
  // A successfully composed card already reserves its own inset. Do not apply
  // region padding a second time. Failed/overflowing legacy compositions still
  // use containment so requested artwork is never left outside its frame.
  const composedInside = (element: NativeSkeleton) => {
    if (!element.contentLayout) return false;
    const card = result.find(e => e.id === element.id);
    if (!card) return false;
    const b = measure(card), ids = new Set(element.children);
    const parts = result.filter(e => ids.has(e.id) || ids.has(libraryInstanceId(e) || '') || e.containerId === card.id);
    return parts.length > 0 && parts.filter(e => !e.isDeleted && e.opacity !== 0).every(e => contains(b, measure(e)));
  };
  const declared = new Map(changes.filter(element => element.type === 'rectangle' && element.children?.length && !element.angle
    && !element.contentSlots && !composedInside(element))
    .map(element => [element.id, element.children!]));
  const descendants = (id: string) => {
    const found = new Set<string>(), pending = [...(declared.get(id) || [])];
    while (pending.length && found.size < 1500) {
      const next = pending.pop()!;
      if (next === id) return undefined;
      if (found.has(next)) continue;
      found.add(next); pending.push(...(declared.get(next) || []));
    }
    return found;
  };
  const regions = [...declared.keys()].map(id => ({ id, members: descendants(id) }))
    .filter((entry): entry is { id: string; members: Set<string> } => Boolean(entry.members))
    .sort((a, b) => a.members.size - b.members.size);
  for (const { id, members } of regions) {
    const node = result.find(element => element.id === id);
    if (!node) continue;
    const byId = new Map(result.map(element => [element.id, element]));
    const belongs = (element: SceneElement) => {
      if (element.type !== 'arrow') return true;
      const ends = endpointIds(element).filter(Boolean) as string[];
      // A lane/subject region must not swallow a different region just because
      // it owns the outgoing arrow. Positional messages between lifelines are
      // different: a declared fragment must cover their complete span.
      return !ends.length || ends.every(end => members.has(end)) || ends.every(end => byId.get(end)?.type === 'line');
    };
    const boxes = result.filter(element => !element.isDeleted && element.opacity !== 0 && belongs(element)
      && (members.has(element.id) || members.has(String(element.containerId))
        || members.has(libraryInstanceId(element) || ''))).map(measure);
    if (!boxes.length) continue;
    const old = measure(node), pad = 20;
    const box = [Math.min(old[0], ...boxes.map(b => b[0] - pad)), Math.min(old[1], ...boxes.map(b => b[1] - pad)),
      Math.max(old[2], ...boxes.map(b => b[2] + pad)), Math.max(old[3], ...boxes.map(b => b[3] + pad))];
    const scope = changes.find(e => e.id === id)!;
    if (!scope.contentRows) result = reserveRegionRowSpace(result, scope, old, box, changes, measure,
      subjectId => new Set([subjectId, ...descendants(subjectId) || []]));
    result = updateBox(result, id, box);
  }
  return result;
}
