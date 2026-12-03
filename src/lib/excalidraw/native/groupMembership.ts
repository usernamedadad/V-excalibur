import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';

/** Group membership is an existing collection, not a missing visual subject.
 * Expand only exact emitted group IDs; never invent members or infer an arrow target. */
export function expandGroupMembership(changes: Map<string, NativeSkeleton>, base: Map<string, SceneElement>, removed: Set<string>) {
  const active = new Map(base);
  changes.forEach((element, id) => active.set(id, element));
  removed.forEach(id => active.delete(id));
  const groups = new Map<string, string[]>();
  active.forEach(element => {
    if (!Array.isArray(element.groupIds)) return;
    element.groupIds.forEach(group => {
      if (typeof group === 'string') groups.set(group, [...(groups.get(group) || []), element.id]);
    });
  });
  changes.forEach((element, id) => {
    if (!element.children) return;
    const children = [...new Set(element.children.flatMap(child => active.has(child) ? [child] : groups.get(child) || [child]))];
    if (JSON.stringify(children) !== JSON.stringify(element.children)) changes.set(id, { ...element, children });
  });
}
