import { NativeDesign, type SceneElement } from '@/lib/excalidraw/native/design';
import type { NativeRecord, NativeSkeleton } from '@/lib/excalidraw/native/protocol';

export type NativeAction = 'create' | 'replace' | 'edit';
/** A content correction can be a complete scene or an edit of the unsaved
 * draft. Compose either into one result relative to the original user scene. */
export class NativeDraftRepair {
  readonly scene: SceneElement[];
  readonly changes: Map<string, NativeSkeleton>;
  constructor(readonly draft: NativeDesign, readonly action: NativeAction) {
    const active = draft.ids(), values = new Map(draft.base);
    draft.changes.forEach(element => values.set(element.id, { ...element }));
    this.scene = [...values.values()].filter(element => active.has(element.id));
    this.changes = new Map(draft.changes);
  }
  compose(correction: NativeDesign, original: SceneElement[], scope: string[], libraryIds: string[], note: string,
    options: { tolerant?: boolean; downgradeLibrary?: (element: NativeSkeleton, existingIds: ReadonlySet<string>) => NativeSkeleton } = {}) {
    const active = correction.ids(), combined = new Map(this.changes);
    correction.changes.forEach(element => combined.set(element.id, element));
    const base = this.action === 'edit' ? original : [];
    const allowedLibrarySet = new Set(libraryIds);
    const design = new NativeDesign(base, [...scope], libraryIds);
    const records: NativeRecord[] = [{ type: 'action', action: this.action }];
    if (note) records.push({ type: 'note', text: note });
    const removed = base.filter(element => !active.has(element.id)).map(element => element.id);
    for (let offset = 0; offset < removed.length; offset += 150) records.push({ type: 'remove', ids: removed.slice(offset, offset + 150) });
    const allIds = new Set([...base.map(e => e.id), ...combined.keys()]);
    const changed = [...combined.values()].filter(element => active.has(element.id)).map(element =>
      options.tolerant && options.downgradeLibrary && element.type === 'library' && !allowedLibrarySet.has(element.libraryItemId || '')
        ? options.downgradeLibrary(element, allIds)
        : element);
    for (let offset = 0; offset < changed.length; offset += 150) records.push({ type: 'upsert', elements: changed.slice(offset, offset + 150) });
    const title = correction.title || this.draft.title || '未命名图稿';
    records.push({ type: 'finish', title });
    for (const record of records) {
      if (record.type === 'finish' && options.tolerant) {
        design.sanitizeMetadata();
        try { design.accept(record); }
        catch { design.salvage(title); }
        continue;
      }
      design.accept(record);
    }
    design.assertComplete();
    return { design, records };
  }
}
