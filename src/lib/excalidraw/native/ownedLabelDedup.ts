import type { SceneElement } from './design';
import type { NativeSkeleton } from './protocol';
import { libraryInstanceId } from '../library/catalog';

const ink = (e: SceneElement) => String(e.originalText ?? e.text ?? '').normalize('NFKC').replace(/\s/g, '');
function overlap(a: SceneElement, b: SceneElement) {
  const width = Math.max(0, Math.min(Number(a.x) + Number(a.width), Number(b.x) + Number(b.width)) - Math.max(Number(a.x), Number(b.x)));
  const height = Math.max(0, Math.min(Number(a.y) + Number(a.height), Number(b.y) + Number(b.height)) - Math.max(Number(a.y), Number(b.y)));
  return width * height / Math.min(Number(a.width) * Number(a.height), Number(b.width) * Number(b.height));
}

/** Coalesce an overlapping, explicitly owned duplicate of an SDK label in a
 * generated scene. Preserve repeated text in different roles, artwork and every
 * connected text subject. Callers keep manually edited existing scenes intact. */
export function deduplicateOwnedLabels(scene: SceneElement[], declarations: readonly NativeSkeleton[]): SceneElement[] {
  const connected = new Set(declarations.flatMap(e => e.connection
    ? [e.connection.start.id, e.connection.end.id] : [e.start?.id, e.end?.id]).filter(Boolean));
  const removed = new Set<string>();
  for (const parent of declarations.filter(e => e.label?.text && e.children?.length)) {
    const labels = scene.filter(e => e.type === 'text' && e.containerId === parent.id && !e.isDeleted);
    if (labels.length !== 1) continue;
    const label = labels[0];
    for (const text of scene) {
      if (text.type !== 'text' || text.containerId || text.angle || text.isDeleted || libraryInstanceId(text)
        || !parent.children!.includes(text.id) || connected.has(text.id) || !ink(label) || ink(label) !== ink(text)) continue;
      if (overlap(label, text) >= .6) removed.add(text.id);
    }
  }
  // A preserved wordmark can be the icon's own caption. Only coalesce a
  // matching, adjacent standalone copy, never an attached or referenced label.
  const referenced = new Set(declarations.flatMap(e => e.children ?? []));
  const wordmarks = scene.filter(e => e.type === 'text' && libraryInstanceId(e) && ink(e));
  for (const text of scene) {
    if (!wordmarks.length) break;
    if (text.type !== 'text' || text.containerId || libraryInstanceId(text) || text.angle ||
      text.locked || Array.isArray(text.groupIds) && text.groupIds.length || connected.has(text.id) || referenced.has(text.id)) continue;
    const near = wordmarks.filter(mark => {
      const gap = Number(text.y) - Number(mark.y) - Number(mark.height);
      return ink(mark) === ink(text) && gap >= -2 && gap <= 26 &&
        Math.abs(Number(mark.x) + Number(mark.width) / 2 - Number(text.x) - Number(text.width) / 2) <= 14;
    });
    if (near.length === 1) removed.add(text.id);
  }
  if (!removed.size) return scene;
  return scene.filter(e => !removed.has(e.id)).map(e => {
    const bound = e.boundElements as { id: string; type: string }[] | undefined;
    return bound?.some(item => removed.has(item.id)) ? { ...e, boundElements: bound.filter(item => !removed.has(item.id)) } : e;
  });
}
