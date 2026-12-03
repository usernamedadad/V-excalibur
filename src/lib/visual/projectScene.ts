import type { VisualDocument } from "./types";
import { isReferenceImage } from "@/lib/excalidraw/referenceLayer";

type NativeElement = Record<string, unknown>;

export function nativeVisualPartId(elementId: string): string {
  return `native-${elementId}`;
}

/** A cached native scene is usable only when it represents this exact visual revision. */
export function visualSceneMatchesDocument(document: VisualDocument, elements: readonly NativeElement[]): boolean {
  let visible: NativeElement[];
  try { visible = elements.filter((element) => element.isDeleted !== true && !isReferenceImage(element, document.id)); }
  catch { return false; }
  if (visible.length !== document.parts.length) return false;
  const partIds = new Set(document.parts.map((part) => part.id));
  for (const element of visible) {
    const metadata = visualMetadata(element);
    if (!metadata || metadata.documentId !== document.id || metadata.revision !== document.revision
      || !partIds.delete(metadata.partId)) return false;
  }
  return partIds.size === 0;
}

export function stampVisualSceneRevision(elements: readonly NativeElement[], document: VisualDocument): NativeElement[] {
  const partIds = new Set(document.parts.map((part) => part.id));
  return elements.map((element) => {
    const data = element.customData;
    const customData = data && typeof data === "object" ? data as Record<string, unknown> : {};
    const visual = customData.visual;
    const existing = visual && typeof visual === "object" ? visual as Record<string, unknown> : null;
    const inferredId = typeof element.id === "string" ? nativeVisualPartId(element.id) : "";
    const partId = typeof existing?.partId === "string" && element.id === `visual-${existing.partId}`
      ? existing.partId : inferredId;
    if (!partIds.has(partId)) return element;
    const autoflow = customData.autoflow;
    return {
      ...element,
      customData: {
        ...customData,
        visual: { ...existing, documentId: document.id, partId, revision: document.revision },
        ...(autoflow && typeof autoflow === "object"
          ? { autoflow: { ...autoflow as Record<string, unknown>, semanticRevision: document.revision } }
          : { autoflow: { semanticId: partId, role: "decoration", schemaVersion: 2, semanticRevision: document.revision } }),
      },
    };
  });
}

function visualMetadata(element: NativeElement): { documentId: string; partId: string; revision: number } | null {
  const data = element.customData;
  if (!data || typeof data !== "object") return null;
  const visual = (data as { visual?: unknown }).visual;
  if (!visual || typeof visual !== "object") return null;
  const { documentId, partId, revision } = visual as Record<string, unknown>;
  return typeof documentId === "string" && typeof partId === "string" && typeof revision === "number"
    ? { documentId, partId, revision } : null;
}
