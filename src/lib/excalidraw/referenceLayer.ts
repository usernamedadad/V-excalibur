type Element = Record<string, unknown>;
type Files = Record<string, unknown>;

/** Raster references belong to a native projection, never to the semantic graph. */
export function markReferenceImage(element: Element, documentId: string): Element {
  return { ...element, customData: { autoflowReference: { schemaVersion: 1, documentId, kind: "raster" } } };
}

/** A malformed/foreign marker is an error, not an excuse to skip semantic validation. */
export function isReferenceImage(element: Element, documentId: string): boolean {
  const data = element.customData as Record<string, unknown> | undefined;
  if (!data || data.autoflowReference === undefined) return false;
  const marker = data.autoflowReference as Record<string, unknown> | null;
  if (!marker || marker.schemaVersion !== 1 || marker.documentId !== documentId || marker.kind !== "raster"
    || data.visual !== undefined || data.autoflow !== undefined || element.type !== "image"
    || typeof element.id !== "string" || !element.id || typeof element.fileId !== "string" || !element.fileId
    || ![element.x, element.y, element.width, element.height].every(value => typeof value === "number" && Number.isFinite(value))
    || Number(element.width) <= 0 || Number(element.height) <= 0) {
    throw new Error("Invalid or foreign reference image");
  }
  return true;
}

export function validateReferenceFiles(elements: readonly Element[], files: Files, documentId: string): void {
  for (const element of elements) {
    if (element.isDeleted === true || !isReferenceImage(element, documentId)) continue;
    const file = files[element.fileId as string] as Record<string, unknown> | undefined;
    const match = typeof file?.dataURL === "string"
      ? /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(file.dataURL) : null;
    if (!match || file?.id !== element.fileId || file?.mimeType !== match[1]
      || match[2].length % 4 !== 0 || match[2].length * 3 / 4 - (match[2].endsWith("==") ? 2 : match[2].endsWith("=") ? 1 : 0) > 1024 * 1024) {
      throw new Error("Missing or invalid reference image file (1MB maximum)");
    }
  }
}

/** Keep references next to their surviving native anchor, preserving their geometry and stacking. */
export function retainReferenceImages(compiled: Element[], previous: readonly Element[], documentId: string): Element[] {
  const references = previous.filter(element => isReferenceImage(element, documentId));
  if (!references.length) return compiled;
  const compiledIds = new Set(compiled.map(element => element.id));
  const buckets = new Map<unknown, Element[]>();
  let anchor: unknown = null;
  for (const element of previous) {
    if (!isReferenceImage(element, documentId)) {
      if (compiledIds.has(element.id)) anchor = element.id;
      continue;
    }
    if (compiledIds.has(element.id)) throw new Error("Reference image ID conflicts with compiled content");
    const bucket = buckets.get(anchor) || [];
    bucket.push(structuredClone(element)); buckets.set(anchor, bucket);
  }
  return [...(buckets.get(null) || []), ...compiled.flatMap(element => [element, ...(buckets.get(element.id) || [])])];
}
