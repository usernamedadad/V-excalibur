import type { ExcalidrawProjection } from "../../diagram/ir/types";
import type { AutoFlowElementData, ExcalidrawSkeletonElement } from "../../diagram/renderers/excalidraw/types";
import type { SceneConnector, SceneDocument, SceneElement, SceneSourceRef } from "../types";
import { assertSceneDocument } from "../validate";
import { cylinderElements } from "./cylinder";

export function sceneToExcalidrawProjection(
  scene: SceneDocument,
  now = new Date().toISOString(),
): ExcalidrawProjection {
  assertSceneDocument(scene);
  return {
    semanticRevision: scene.sourceRevision,
    updatedAt: now,
    elements: scene.elements.flatMap(element => element.type === "shape" && element.shape === "cylinder"
      ? cylinderElements(element, toExcalidrawElement(element)) : [toExcalidrawElement(element)]),
  };
}

function toExcalidrawElement(element: SceneElement): ExcalidrawSkeletonElement {
  const common = {
    id: element.id,
    x: element.x,
    y: element.y,
    ...(element.angle ? { angle: element.angle } : {}),
    ...(element.groupIds ? { groupIds: element.groupIds } : {}),
    ...element.style,
    customData: customData(element.sourceRef),
  };
  if (element.type === "shape") {
    return { ...common, type: element.shape === "cylinder" ? "rectangle" : element.shape, width: element.width, height: element.height };
  }
  if (element.type === "text") {
    return {
      ...common,
      type: "text",
      text: element.text,
      fontFamily: element.fontFamily,
      fontSize: element.fontSize,
      fontWeight: element.fontWeight,
      textAlign: element.textAlign,
      verticalAlign: element.verticalAlign,
    };
  }
  return connectorElement(element, common);
}

function connectorElement(
  element: SceneConnector,
  common: {
    id: string;
    x: number;
    y: number;
    customData: { autoflow: AutoFlowElementData };
    [key: string]: unknown;
  },
): ExcalidrawSkeletonElement {
  const first = element.points[0];
  const relative = element.points.map((point) => [point.x - first.x, point.y - first.y]);
  const xs = relative.map(([x]) => x);
  const ys = relative.map(([, y]) => y);
  const isSemanticEdge = element.sourceRef.role === "edge";
  return {
    ...common,
    type: element.directed || element.startArrowhead || element.endArrowhead ? "arrow" : "line",
    x: first.x,
    y: first.y,
    width: Math.max(1, Math.max(...xs) - Math.min(...xs)),
    height: Math.max(1, Math.max(...ys) - Math.min(...ys)),
    points: relative,
    ...(element.sourceBinding ? { start: { id: element.sourceBinding.elementId } } : {}),
    ...(element.targetBinding ? { end: { id: element.targetBinding.elementId } } : {}),
    ...(isSemanticEdge ? {
      startArrowhead: element.startArrowhead ?? null,
      endArrowhead: element.endArrowhead ?? null,
    } : {}),
  };
}

function customData(source: SceneSourceRef): {
  autoflow: AutoFlowElementData;
  visual?: { documentId: string; partId: string; revision: number; instanceId?: string; parentId?: string };
} {
  if (source.kind === "visual") {
    return {
      autoflow: {
        semanticId: source.semanticId,
        role: "decoration",
        schemaVersion: 2,
        semanticRevision: source.revision,
      },
      visual: {
        documentId: source.documentId,
        partId: source.semanticId,
        revision: source.revision,
        ...(source.instanceId ? { instanceId: source.instanceId } : {}),
        ...(source.parentId ? { parentId: source.parentId } : {}),
      },
    };
  }
  return {
    autoflow: {
      semanticId: source.semanticId,
      role: source.role,
      schemaVersion: 2,
      semanticRevision: source.revision,
      ...(source.sectionRole ? { sectionRole: source.sectionRole } : {}),
      ...(source.memberIndex !== undefined ? { memberIndex: source.memberIndex } : {}),
      ...(source.memberFormat ? { memberFormat: source.memberFormat } : {}),
    },
  };
}
