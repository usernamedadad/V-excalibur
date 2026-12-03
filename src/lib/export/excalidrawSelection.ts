export function exportSceneElements<T extends { id: string; isDeleted?: boolean; boundElements?: readonly { id: string; type: string }[] | null }>(elements: readonly T[], selectedIds?: Record<string, boolean>) {
  const active = elements.filter(element => !element.isDeleted);
  if (!selectedIds) return active;
  const ids = new Set(Object.keys(selectedIds).filter(id => selectedIds[id]));
  for (const element of active) {
    if (!ids.has(element.id)) continue;
    element.boundElements?.forEach(bound => { if (bound.type === "text") ids.add(bound.id); });
  }
  const selected = active.filter(element => ids.has(element.id));
  if (!selected.length) throw new Error("No selected elements to export");
  return selected;
}
