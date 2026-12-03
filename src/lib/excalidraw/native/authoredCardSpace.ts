import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { libraryInstanceId } from '../library/catalog';

type Box = readonly number[];
type Measure = (element: SceneElement) => Box;
const valid = (b: Box) => b.length === 4 && b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1];
const overlap = (a: Box, b: Box, axis: number) => Math.min(a[axis + 2], b[axis + 2]) > Math.max(a[axis], b[axis]) + 1;
const intersects = (a: Box, b: Box) => overlap(a,b,0) && overlap(a,b,1);
const contains = (a: Box, b: Box) => a[0] <= b[0] + 1 && a[1] <= b[1] + 1 && a[2] >= b[2] - 1 && a[3] >= b[3] - 1;

/** Reserve growth along an already authored separation. No invented rows,
 * comparable families, ownership, or business/connector relationships. */
export function reserveAuthoredCardSpace(scene: SceneElement[], declarations: readonly NativeSkeleton[], measure: Measure): SceneElement[] {
  const declared = new Map(declarations.map(e => [e.id, e]));
  const groups = new Map<string,string[]>();
  declarations.forEach(e=>e.groupIds?.forEach(group=>groups.set(group,[...groups.get(group)||[],e.id])));
  const membership = new Map<string,Set<string>>();
  const members = (id: string) => {
    if (membership.has(id)) return membership.get(id)!;
    const ids = new Set<string>(), pending = [id];
    while (pending.length && ids.size < 1500) {
      const next = pending.pop()!;
      if (ids.has(next)) continue;
      ids.add(next); pending.push(...declared.get(next)?.children || []);
      for(const group of declared.get(next)?.groupIds || []) {
        const peers=groups.get(group)||[];
        if(!peers.some(peer=>declared.get(peer)?.type==='arrow'))pending.push(...peers);
      }
    }
    membership.set(id,ids);
    return ids;
  };
  let result = scene;
  const scopes = declarations.filter(e => e.children?.length && !e.contentSlots && !e.contentRows && !e.angle)
    .sort((a, b) => members(a.id).size - members(b.id).size);
  for (const scope of scopes) {
    const children = scope.children!.flatMap(id => {
      const node = declared.get(id);
      if (!node || node.angle || !['rectangle', 'ellipse', 'diamond', 'library'].includes(node.type)) return [];
      const original = [node.x, node.y, node.x + Number(node.width), node.y + Number(node.height)];
      return valid(original) ? [{ id, original, ids: members(id) }] : [];
    });
    const owned=new Set<string>();
    const ambiguous=children.some(child=>[...child.ids].some(id=>{
      if(id===scope.id||owned.has(id))return true;
      owned.add(id);return false;
    }));
    if(ambiguous)continue;
    const edges: Array<{ from: typeof children[number]; to: typeof children[number]; axis: number; gap: number }> = [];
    for (const a of children) for (const b of children) {
      if (a.id === b.id || ![...a.ids, ...b.ids].some(id => declared.get(id)?.contentSlots)
        || [...a.ids].some(id => b.ids.has(id))) continue;
      for (const axis of [0, 1]) {
        const gap = b.original[axis] - a.original[axis + 2];
        if (gap >= -1 && overlap(a.original, b.original, 1 - axis)) edges.push({ from: a, to: b, axis, gap: Math.max(0, gap) });
      }
    }
    for (let pass = 0; pass < Math.min(children.length, 24); pass++) {
      let moved = false;
      const byId = new Map(result.map(e => [e.id, e]));
      for (const edge of edges) {
        const from = byId.get(edge.from.id), to = byId.get(edge.to.id);
        if (!from || !to) continue;
        const a = measure(from), b = measure(to);
        if (!valid(a) || !valid(b) || !overlap(a, b, 1 - edge.axis)) continue;
        const delta = a[edge.axis + 2] + edge.gap - b[edge.axis];
        if (delta < .01 || delta > 30_000) continue;
        const owns = (e: SceneElement) => edge.to.ids.has(e.id) || edge.to.ids.has(String(e.containerId))
          || edge.to.ids.has(libraryInstanceId(e) || '');
        const coordinate = edge.axis ? 'y' : 'x';
        if (result.some(e => owns(e) && (!Number.isFinite(Number(e[coordinate])) || Math.abs(Number(e[coordinate]) + delta) > 30_000))) continue;
        const targets=result.filter(e=>owns(e)&&!e.isDeleted&&e.opacity!==0).map(measure).filter(valid)
          .map(box=>{const target=[...box];target[edge.axis]+=delta;target[edge.axis+2]+=delta;return target;});
        const blocked=result.some(e=>{
          if(owns(e)||e.isDeleted||e.opacity===0||!['rectangle','ellipse','diamond','text','image'].includes(e.type))return false;
          const box=measure(e);if(!valid(box))return false;
          // An undeclared caption must not be left behind; outer scopes may grow.
          return e.type==='text'&&contains(b,box) || !contains(box,b)&&targets.some(target=>intersects(target,box));
        });
        if(blocked)continue;
        result = result.map(e => {
          if(!owns(e)||e.type==='arrow'&&!libraryInstanceId(e))return e;
          const moved={...e,[coordinate]:Number(e[coordinate])+delta};byId.set(e.id,moved);return moved;
        });
        moved = true;
      }
      if (!moved) break;
    }
  }
  return result;
}
