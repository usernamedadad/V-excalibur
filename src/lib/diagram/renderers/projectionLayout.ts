import type { DiagramDocument } from "../ir/types";
import type { LayoutGraph } from "../layout/types";
import { layoutGraphFromExcalidrawProjection } from "./excalidraw/projectionLayout";
import { projectionLayouts } from "../../performance/renderCaches";

export type NativeProjection = "excalidraw";

export function latestProjectionSource(document: DiagramDocument): NativeProjection | undefined {
  const excalidraw = document.projections.excalidraw;
  return excalidraw?.elements.length ? "excalidraw" : undefined;
}

export function projectionNeedsRefresh(document: DiagramDocument, target: NativeProjection): boolean {
  const current = document.projections[target];
  if (!current || current.semanticRevision < document.revision) return true;
  return false;
}

/** Use the most recently edited native canvas as the geometry source. */
export async function latestProjectionLayout(document: DiagramDocument): Promise<LayoutGraph | undefined> {
  const source = latestProjectionSource(document);
  if (!source) return undefined;
  // Full document content is intentional: equal semantic revision alone does not
  // imply equal manually edited geometry, locks, labels, or layout options.
  const key = JSON.stringify([source, document]);
  return projectionLayouts.get(key, () => layoutGraphFromExcalidrawProjection(document));
}
