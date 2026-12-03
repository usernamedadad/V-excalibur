type Element = Readonly<Record<string, unknown>>;
const clear = (color: unknown) => typeof color === 'string' && ['transparent', 'none', ''].includes(color.trim().toLowerCase());

/** Zero-opacity alignment guides are not the drawing's visual footprint. */
export function visibleLibraryArtwork<T extends Element>(elements: readonly T[]): T[] {
  return elements.filter(element => !element.isDeleted && element.opacity !== 0
    && !(clear(element.strokeColor) && clear(element.backgroundColor)));
}

/** Drop unused invisible guides from AI instances, retaining any invisible
 * target needed by a visible element's bindings. Never mutate the source pack. */
export function libraryInstanceSource<T extends Element>(elements: readonly T[]): T[] {
  const byId = new Map(elements.map(element => [String(element.id), element]));
  const keep = new Set(visibleLibraryArtwork(elements).map(element => String(element.id)));
  const pending = [...keep];
  while (pending.length) {
    const element = byId.get(pending.pop()!);
    if (!element) continue;
    const bindings = [element.startBinding, element.endBinding] as ({ elementId?: string } | undefined)[];
    const references = [element.containerId, element.frameId, ...bindings.map(binding => binding?.elementId),
      ...((element.boundElements || []) as { id: string }[]).map(binding => binding.id)];
    for (const reference of references) {
      if (typeof reference !== 'string' || keep.has(reference) || !byId.has(reference) || byId.get(reference)!.isDeleted) continue;
      keep.add(reference); pending.push(reference);
    }
  }
  return elements.filter(element => keep.has(String(element.id)));
}
