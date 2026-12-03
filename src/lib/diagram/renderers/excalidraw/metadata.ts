import type { AutoFlowElementData } from "./types";

type SceneElement = Record<string, unknown> & {
  id?: string;
  type?: string;
  containerId?: string | null;
  customData?: Record<string, unknown> & { autoflow?: AutoFlowElementData };
};

export function ensureExcalidrawProjectionMetadata(
  elements: SceneElement[],
  semanticRevision: number,
): SceneElement[] {
  const metadataById = new Map<string, AutoFlowElementData>();
  for (const element of elements) {
    const metadata = element.customData?.autoflow;
    if (element.id && metadata) metadataById.set(element.id, metadata);
  }

  return elements.map((element) => {
    const existing = element.customData?.autoflow;
    if (existing) return withMetadata(element, { ...existing, semanticRevision });
    if (element.type !== "text" || !element.containerId) return element;
    const parent = metadataById.get(element.containerId);
    if (!parent || parent.role !== "edge") return element;
    return withMetadata(element, {
      semanticId: parent.semanticId,
      role: "edge-label",
      schemaVersion: 2,
      semanticRevision,
    });
  });
}

function withMetadata(element: SceneElement, autoflow: AutoFlowElementData): SceneElement {
  return {
    ...element,
    customData: { ...element.customData, autoflow },
  };
}
