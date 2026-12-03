import { sceneToExcalidrawProjection } from "../../../scene/adapters/excalidraw";
import { sceneFromDiagram } from "../../../scene/fromDiagram";
import type { DiagramDocument, ExcalidrawProjection } from "../../ir/types";
import type { LayoutGraph } from "../../layout/types";
import type { ExcalidrawSkeletonElement } from "./types";

export function renderExcalidrawProjection(
  document: DiagramDocument,
  layout: LayoutGraph,
  now = new Date().toISOString(),
): ExcalidrawProjection {
  const projection = sceneToExcalidrawProjection(sceneFromDiagram(document, layout), now);
  const tree = layout.metadata.engineVersion === "tidy-tree-1" || layout.metadata.engineVersion === "hub-spoke-1";
  if (!tree && document.kind !== "architecture" && layout.metadata.engineVersion !== "time-lanes-1") return projection;
  const elements = projection.elements as ExcalidrawSkeletonElement[];
  return { ...projection, elements: elements.map(element =>
    element.type === "arrow" && element.customData.autoflow.role === "edge"
      ? { ...element, customData: { ...element.customData,
        autoflow: { ...element.customData.autoflow, routeMode: tree ? "compiled-tree" as const : "compiled-orthogonal" as const } } }
      : element) };
}
