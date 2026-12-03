import { SCENE_SCHEMA_VERSION, type SceneDocument, type SceneElement, type ScenePoint, type VisualSceneSourceRef } from "../scene/types";
import type { VisualDocument, VisualPart } from "./types";
import { assertVisualDocument } from "./validate";

export function sceneFromVisual(document: VisualDocument): SceneDocument {
  assertVisualDocument(document);
  return {
    schemaVersion: SCENE_SCHEMA_VERSION,
    id: `scene-${document.id}`,
    sourceDocumentId: document.id,
    sourceRevision: document.revision,
    width: document.width,
    height: document.height,
    elements: document.parts.map((part, order) => toElement(document, part, order)),
  };
}

function toElement(document: VisualDocument, part: VisualPart, order: number): SceneElement {
  const primitive = part.primitive;
  const sourceRef: VisualSceneSourceRef = {
    kind: "visual", documentId: document.id, revision: document.revision,
    semanticId: part.id, role: "visual-part",
    ...(part.instanceId ? { instanceId: part.instanceId } : {}),
    ...(part.parentId ? { parentId: part.parentId } : {}),
  };
  const common = { id: `visual-${part.id}`, order, groupIds: part.groupIds,
    ...(part.angle ? { angle: part.angle } : {}), style: part.style, sourceRef };
  if (primitive.kind === "shape") {
    return { ...common, type: "shape", shape: primitive.shape,
      x: primitive.x, y: primitive.y, width: primitive.width, height: primitive.height };
  }
  if (primitive.kind === "text") {
    return { ...common, type: "text", x: primitive.x, y: primitive.y,
      text: primitive.text, fontSize: primitive.fontSize };
  }
  const points: ScenePoint[] = [...primitive.points];
  if (primitive.closed && (points[0].x !== points.at(-1)?.x || points[0].y !== points.at(-1)?.y)) {
    points.push(points[0]);
  }
  return { ...common, type: "connector", x: points[0].x, y: points[0].y,
    points, directed: false };
}
