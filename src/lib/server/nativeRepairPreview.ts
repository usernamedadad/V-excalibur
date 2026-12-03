import { NativeDesign, type SceneElement } from '@/lib/excalidraw/native/design';
import type { NativeRecord } from '@/lib/excalidraw/native/protocol';
import type { NativeAction, NativeDraftRepair } from './nativeDraftRepair';

/** A separately validated snapshot; an unresolved correction never erases the
 * last visible preview. This does not commit or run semantic acceptance. */
export function nativeRepairPreview(design: NativeDesign, draft: NativeDraftRepair | undefined,
  action: NativeAction, original: SceneElement[], scope: string[], libraryIds: string[]): NativeRecord[] | undefined {
  // A replacement's first valid element is not a replacement for the whole
  // previous preview. Publish that full scene only after final validation.
  if (draft && action !== 'edit') return undefined;
  try {
    let candidate: NativeDesign;
    if (draft && action === 'edit') candidate = draft.compose(design, original, scope, libraryIds, '').design;
    else {
      candidate = new NativeDesign(action === 'edit' ? original : [], [...scope], libraryIds);
      if (design.removed.size) candidate.accept({ type: 'remove', ids: [...design.removed] });
      candidate.accept({ type: 'upsert', elements: [...design.changes.values()] });
      candidate.accept({ type: 'finish', title: design.title || '预览' });
    }
    const elements = [...candidate.changes.values()];
    const records: NativeRecord[] = [{ type: 'action', action: draft && action === 'edit' ? draft.action : action }];
    const removed = [...candidate.removed];
    for (let i = 0; i < removed.length; i += 150) records.push({ type: 'remove', ids: removed.slice(i, i + 150) });
    for (let i = 0; i < elements.length; i += 150) records.push({ type: 'upsert', elements: elements.slice(i, i + 150) });
    return records;
  } catch { return undefined; } // Forward references may still be arriving.
}
