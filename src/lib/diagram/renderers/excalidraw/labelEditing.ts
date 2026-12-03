import type { DiagramDocument } from "../../ir/types";
import { packCollidingEdgeLabels } from "../../routing/labelPacking";
import type { RoutingRect } from "../../routing/geometry";
import { layoutGraphFromExcalidrawProjection } from "./projectionLayout";
import type { AutoFlowElementData } from "./types";

type Element = Record<string, unknown> & {
  id?: string; type?: string; x?: number; y?: number; width?: number; height?: number;
  customData?: { autoflow?: AutoFlowElementData };
};

/** Repair generated labels against actual native geometry after an idle edit.
 * Paths, nodes, edited text and styles stay untouched. Manual label placements
 * remain reserved obstacles on subsequent drags, saves and reopening. */
export function repairNativeEdgeLabels(document: DiagramDocument, elements: Record<string, unknown>[]):
  Record<string, unknown>[] {
  if (document.kind === "sequence") return elements;
  const previous = new Map((document.projections.excalidraw?.elements ?? []).map(e => [e.id, e]));
  if (!previous.size) return elements;
  const scene = elements.filter(e => !e.isDeleted) as Element[];
  const labels = scene.filter(e => e.type === "text" && data(e)?.role === "edge-label" && validBox(e));
  const manual = new Set(labels.filter(e => {
    const old = previous.get(e.id);
    return old && (old.x !== e.x || old.y !== e.y);
  }).map(e => e.id));
  const movedGeometry = scene.some(e => ["node", "container", "edge"].includes(data(e)?.role ?? "")
    && previous.has(e.id) && geometryKey(e) !== geometryKey(previous.get(e.id)!));
  if (!movedGeometry && !manual.size) return elements;
  const graph = layoutGraphFromExcalidrawProjection(document, scene);
  const labelBySource = new Map(labels.map(e => [data(e)!.semanticId, e]));
  const geometry = scene.filter(e => validBox(e) && (["node", "node-title", "node-description", "container-title", "document-title", "member"].includes(data(e)?.role ?? "")
    || !data(e) && ["text", "rectangle", "ellipse", "diamond"].includes(e.type ?? ""))).map(e => paddedBox(e));
  const edges = graph.edges.map(edge => {
    const label = labelBySource.get(edge.id);
    const locked = label && (label.locked || data(label)?.labelPositionLocked || manual.has(label.id));
    return { ...edge, routeLocked: Boolean(locked) || !movedGeometry,
      labelMeasurement: label ? { width: label.width!, height: label.height!, lines: [String(label.text ?? "")], lineHeight: label.height! } : undefined };
  });
  const packed = packCollidingEdgeLabels(edges, geometry);
  const shifts = new Map<string, { x: number; y: number }>();
  for (const edge of packed) {
    const label = labelBySource.get(edge.id);
    if (!label || !edge.labelBounds || edge.labelBounds.x === label.x && edge.labelBounds.y === label.y) continue;
    shifts.set(edge.id, { x: edge.labelBounds.x - label.x!, y: edge.labelBounds.y - label.y! });
  }
  if (!shifts.size && !manual.size) return elements;
  return (elements as Element[]).map(element => {
    const metadata = data(element);
    if (!metadata || element.isDeleted) return element;
    const shift = shifts.get(metadata.semanticId);
    const movable = metadata.role === "edge-label" || metadata.role === "decoration" && element.id?.endsWith("-label-backing");
    const pin = manual.has(element.id) && !metadata.labelPositionLocked;
    if ((!shift || !movable) && !pin) return element;
    return { ...element, ...(shift && movable ? { x: element.x! + shift.x, y: element.y! + shift.y } : {}),
      ...(pin ? { customData: { ...element.customData, autoflow: { ...metadata, labelPositionLocked: true } } } : {}),
      version: Number(element.version || 0) + 1, versionNonce: Math.floor(Math.random() * 0x7fffffff) };
  });
}

function data(element: Element) { return element.customData?.autoflow; }
function validBox(e: Element): boolean {
  return [e.x, e.y, e.width, e.height].every(value => typeof value === "number" && Number.isFinite(value))
    && Number(e.width) > 0 && Number(e.height) > 0;
}
function paddedBox(e: Element): RoutingRect {
  return { x: e.x! - 4, y: e.y! - 2, width: e.width! + 8, height: e.height! + 4 };
}
function geometryKey(e: Record<string, unknown>): string {
  return JSON.stringify([e.x, e.y, e.width, e.height, e.points]);
}
