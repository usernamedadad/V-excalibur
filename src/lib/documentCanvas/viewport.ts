/** Frame the first row of notes and support documents saved with earlier layouts. */
export function documentViewport<T extends Record<string, unknown>>(elements: T[]): T[] {
  const first = elements.find(element => (element.customData as { documentSource?: unknown } | undefined)?.documentSource);
  if (!first) return elements;
  const data = first.customData as { documentNote?: { layout?: string }; documentCanvas?: { documentHash?: string } };
  if (!data.documentNote) return [first];
  if (data.documentNote.layout === 'board') return [first];
  if (data.documentNote.layout === 'document') {
    return [{ ...first, height: Math.min(Number(first.height), Number(first.width) * 0.95) }];
  }
  return elements.filter(element => {
    const item = element.customData as typeof data | undefined;
    return item?.documentCanvas?.documentHash === data.documentCanvas?.documentHash &&
      ((item?.documentNote && element.y === first.y) || Number(element.y) < Number(first.y));
  });
}
