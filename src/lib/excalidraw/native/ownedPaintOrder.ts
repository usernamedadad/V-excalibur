import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { libraryInstanceId } from '../library/instantiate';

/** Explicit ownership determines paint order, never proximity or icon meaning.
 * A late opaque card must not cover its earlier emitted editable artwork. */
export function ownedPaintOrder(scene: SceneElement[], declarations: readonly NativeSkeleton[]): SceneElement[] {
  const byId = new Map(scene.map(e => [e.id, e]));
  const declared = new Map(declarations.map(e => [e.id, e]));
  // An owned message can refer to a shared line outside the region's children.
  // Keep that line above the background as well, using explicit references only.
  const referencedLines = (id: string) => {
    const child = declared.get(id);
    if (child?.type !== 'arrow') return [];
    return [child.start?.id, child.end?.id].filter((ref): ref is string => !!ref && byId.get(ref)?.type === 'line');
  };
  const groups = new Map<string, string[]>();
  for (const e of scene) {
    const keys = [...((e.groupIds || []) as string[]), libraryInstanceId(e)].filter((key): key is string => !!key);
    for (const key of keys) groups.set(key, [...(groups.get(key) || []), e.id]);
  }
  const parents = new Map<string, string[]>();
  for (const owner of declarations.filter(e => ['rectangle', 'frame'].includes(e.type) && e.children?.length)) {
    if (!byId.has(owner.id)) continue;
    for (const child of owner.children!) {
      for (const id of new Set([child, ...(groups.get(child) || []), ...referencedLines(child)])) {
        if (id !== owner.id && byId.has(id)) parents.set(id, [...(parents.get(id) || []), owner.id]);
      }
    }
  }
  const result: SceneElement[] = [], visiting = new Set<string>(), emitted = new Set<string>();
  const emit = (id: string) => {
    if (emitted.has(id) || visiting.has(id)) return;
    visiting.add(id);
    for (const parent of parents.get(id) || []) emit(parent);
    visiting.delete(id); emitted.add(id); result.push(byId.get(id)!);
  };
  scene.forEach(e => emit(e.id));
  return result;
}
