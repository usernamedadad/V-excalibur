import type { ChangeKind, EditPlan, EditGroup } from '@/lib/excalidraw/native/editPlan';
export { editChanges } from '@/lib/excalidraw/native/editPlan';
export type { ChangeKind } from '@/lib/excalidraw/native/editPlan';

export interface EditReview {
  changes: ReadonlyMap<string, ChangeKind>;
  original: boolean;
  groups: EditGroup[];
  accepted: ReadonlySet<string>;
  toggle: (id: string) => void;
  show: (original: boolean) => void;
  apply: () => void;
}

// Discard, Stop and unmount all cancel the same pending decision.
export function waitForEditReview(signal: AbortSignal, changes: EditReview['changes'],
  preview: (original: boolean) => void, publish: (review: EditReview) => void,
  selection?: { plan: EditPlan; update: (result: ReturnType<EditPlan['select']>) => void }) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    let settled = false;
    const groups = selection?.plan.groups ?? [];
    const accepted = new Set(selection?.plan.defaults);
    function finish(complete: () => void) {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', abort);
      complete();
    }
    function abort() { finish(() => reject(signal.reason)); }
    function toggle(id: string) {
      if (settled || !groups.some(group => group.id === id && !group.locked)) return;
      if (accepted.has(id)) accepted.delete(id);
      else accepted.add(id);
      show(false);
    }
    function show(original: boolean) {
      if (settled) return;
      try {
        if (selection) {
          const result = selection.plan.select([...accepted]);
          changes = result.changes;
          selection.update(result);
        }
        preview(original);
        publish({ changes, original, groups, accepted: new Set(accepted), toggle, show,
          apply: () => { if (changes.size) finish(resolve); } });
      } catch (error) {
        finish(() => reject(error));
      }
    }
    signal.addEventListener('abort', abort, { once: true });
    show(false);
  });
}
