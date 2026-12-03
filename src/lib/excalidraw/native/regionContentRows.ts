import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { libraryInstanceId } from '../library/catalog';
import { reserveRegionRowSpace } from './regionRowSpace';

type Box = readonly number[];
type Measure = (element: SceneElement) => Box;
const contains = (a: Box, b: Box) => a[0] <= b[0] + 1 && a[1] <= b[1] + 1 && a[2] >= b[2] - 1 && a[3] >= b[3] - 1;
const overlaps = (a: Box, b: Box) => a[0] < b[2] - 1 && a[2] > b[0] + 1 && a[1] < b[3] - 1 && a[3] > b[1] + 1;
const valid = (b: Box) => b.length === 4 && b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1];

/** Only execute rows explicitly chosen by the model inside a declared scope.
 * No inferred business roles, new membership, relationship or page template. */
export function layoutRegionContentRows(scene: SceneElement[], declarations: readonly NativeSkeleton[], measure: Measure): SceneElement[] {
  const scopes = declarations.filter(e => e.contentRows?.length).length;
  if (!scopes) return scene;
  let result = scene;
  for (let pass = 0; pass < Math.min(16, scopes + 1); pass++) {
    const next = layoutPass(result, declarations, measure);
    if (next.every((element, index) => element === result[index])) return result;
    result = next;
  }
  return result;
}

function layoutPass(scene: SceneElement[], declarations: readonly NativeSkeleton[], measure: Measure): SceneElement[] {
  const declared = new Map(declarations.map(e => [e.id, e]));
  const groups = new Map<string, string[]>();
  declarations.forEach(e => e.groupIds?.forEach(group => groups.set(group, [...groups.get(group) || [], e.id])));
  const descendants = (id: string) => {
    const members = new Set<string>(), pending = [id];
    while (pending.length && members.size <= 1500) {
      const next = pending.pop()!;
      if (members.has(next)) continue;
      members.add(next); pending.push(...declared.get(next)?.children || []);
      for (const group of declared.get(next)?.groupIds || []) {
        const peers = groups.get(group) || [];
        if (!peers.some(id => declared.get(id)?.type === 'arrow')) pending.push(...peers);
      }
    }
    return members;
  };
  let result = scene;
  const scopes = declarations.filter(e => e.type === 'rectangle' && e.contentRows?.length && !e.angle)
    .sort((a, b) => descendants(a.id).size - descendants(b.id).size);
  for (const scope of scopes) {
    const byId = new Map(result.map(e => [e.id, e])), region = byId.get(scope.id);
    const connectorLabel = (element: SceneElement) => element.type === 'text'
      && typeof element.containerId === 'string' && byId.get(element.containerId)?.type === 'arrow';
    if (!region || region.angle) continue;
    const before = measure(region), rows = scope.contentRows!;
    const ids = rows.flat(), all = descendants(scope.id);
    if (!valid(before) || new Set(ids).size !== ids.length || ids.some(id => !byId.has(id) || !scope.children?.includes(id))) continue;
    const owned = new Map(ids.map(id => [id, descendants(id)]));
    const membership = new Map<string, string>();
    let ambiguous = false;
    for (const id of ids) {
      for (const child of owned.get(id)!) {
        if (child === scope.id || membership.has(child)) ambiguous = true;
        membership.set(child, id);
      }
    }
    if (ambiguous || ids.some(id => byId.get(id)!.angle || ['arrow', 'line'].includes(byId.get(id)!.type))) continue;
    // SDK labels and complete library instances follow their declared owner.
    const owner = (e: SceneElement) => membership.get(e.id) || membership.get(String(e.containerId))
      || membership.get(libraryInstanceId(e) || '');
    const parts = new Map(ids.map(id => [id, result.filter(e => owner(e) === id)]));
    const boxes = new Map(ids.map(id => {
      const visible = parts.get(id)!.filter(e => !e.isDeleted && e.opacity !== 0 && e.type !== 'arrow').map(measure).filter(valid);
      return [id, visible.length ? [Math.min(...visible.map(b => b[0])), Math.min(...visible.map(b => b[1])),
        Math.max(...visible.map(b => b[2])), Math.max(...visible.map(b => b[3]))] : undefined];
    }));
    if (ids.some(id => !boxes.get(id))) continue;
    // A free business caption may be visually beside a row member without
    // declaring ownership. Moving only the icon would break that association.
    // Keep the authored composition until the complete subject is grouped;
    // do not guess caption ownership from names or nearest distance.
    const firstRowTop = Math.min(...ids.map(id => boxes.get(id)![1]));
    const detachedText = result.some(e => {
      if (e.type !== 'text' || e.isDeleted || e.opacity === 0 || owner(e) || connectorLabel(e)) return false;
      const b = measure(e);
      const inside = valid(b) ? contains(before, b) : Number(e.x) >= before[0] && Number(e.x) < before[2]
        && Number(e.y) >= before[1] && Number(e.y) < before[3];
      const heading = scope.children?.includes(e.id) && Number(e.y) < before[1] + 64 && Number(e.y) < firstRowTop;
      return inside && !heading;
    });
    if (detachedText) continue;
    const pad = 20, horizontalGap = 32, verticalGap = 40;
    const headingBottom = Math.max(before[1] + pad, ...result.filter(e => e.type === 'text' && !owner(e)
      && scope.children?.includes(e.id) && Number(e.y) < before[1] + 64).map(measure).filter(valid).map(b => b[3] + 16));
    const metrics = rows.map(row => ({
      width: row.reduce((sum, id) => sum + boxes.get(id)![2] - boxes.get(id)![0], horizontalGap * (row.length - 1)),
      height: Math.max(...row.map(id => boxes.get(id)![3] - boxes.get(id)![1])),
    }));
    const width = Math.max(before[2] - before[0], ...metrics.map(row => row.width + pad * 2));
    const height = Math.max(before[3] - before[1], headingBottom - before[1]
      + metrics.reduce((sum, row) => sum + row.height, 0) + verticalGap * (rows.length - 1) + pad);
    if (width > 30_000 || height > 30_000) continue;
    const after = [before[0], before[1], before[0] + width, before[1] + height];
    const candidateScene = reserveRegionRowSpace(result, scope, before, after, declarations, measure, descendants);
    // Expanding an internal scope cannot swallow its sibling or a separate note.
    const external = candidateScene.filter(e => !all.has(e.id) && !all.has(String(e.containerId))
      && !all.has(libraryInstanceId(e) || '') && !e.isDeleted && e.opacity !== 0
      && !connectorLabel(e)
      && ['rectangle', 'ellipse', 'diamond', 'text', 'image'].includes(e.type));
    if (external.some(e => { const b = measure(e); return valid(b) && !contains(b, before) && overlaps(after, b) && !overlaps(before, b); })) continue;
    let y = headingBottom;
    const shifts = new Map<string, { x: number; y: number }>();
    rows.forEach((row, i) => {
      let x = before[0] + (width - metrics[i].width) / 2;
      row.forEach(id => {
        const b = boxes.get(id)!;
        shifts.set(id, { x: x - b[0], y: y + (metrics[i].height - b[3] + b[1]) / 2 - b[1] });
        x += b[2] - b[0] + horizontalGap;
      });
      y += metrics[i].height + verticalGap;
    });
    const unplaced = candidateScene.filter(e => e.id !== scope.id && all.has(e.id) && !owner(e) && !e.isDeleted
      && !connectorLabel(e)
      && e.opacity !== 0 && ['rectangle', 'ellipse', 'diamond', 'text', 'image'].includes(e.type));
    const blockers = [...unplaced, ...external.filter(e => !contains(measure(e), before))].map(measure).filter(valid);
    if (ids.some(id => {
      const b = boxes.get(id)!, shift = shifts.get(id)!;
      const target = [b[0] + shift.x, b[1] + shift.y, b[2] + shift.x, b[3] + shift.y];
      return blockers.some(other => overlaps(target, other));
    })) continue;
    result = candidateScene.map(e => {
      if (e.id === scope.id) return width === Number(e.width) && height === Number(e.height) ? e : { ...e, width, height };
      const shift = shifts.get(owner(e) || '');
      if (!shift || Math.abs(shift.x) + Math.abs(shift.y) < .01) return e;
      return { ...e, x: Number(e.x) + shift.x, y: Number(e.y) + shift.y };
    });
  }
  return result;
}
