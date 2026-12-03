import type { SceneStyle } from "@/lib/scene/types";
import type { VisualDocument, VisualPart, VisualPrimitive } from "./types";
import { assertVisualDocument } from "./validate";
import { nativeVisualPartId } from "./projectScene";
import { isReferenceImage } from "@/lib/excalidraw/referenceLayer";

type NativeElement = Record<string, unknown>;
const SHAPES = new Set(["rectangle", "ellipse", "diamond"]);
const STYLE_KEYS = ["backgroundColor", "strokeColor", "strokeWidth", "strokeStyle",
  "fillStyle", "roughness", "opacity", "roundness"] as const;

/** Sync native parts and accept new editable primitives as decorative parts. */
export function syncVisualExcalidrawScene(
  document: VisualDocument,
  elements: readonly NativeElement[],
  restorableParts?: ReadonlyMap<string, VisualPart>,
): VisualDocument {
  assertVisualDocument(document);
  const visible = elements.filter((element) => element.isDeleted !== true);
  const byPartId = new Map<string, NativeElement>();
  const knownParts = new Set(document.parts.map((part) => part.id));
  const seenElementIds = new Set<string>();
  const additions: VisualPart[] = [];
  const orderedPartIds: string[] = [];
  const existingParts = new Map(document.parts.map((part) => [part.id, part]));
  for (const element of visible) {
    if (typeof element.id !== "string" || !element.id || element.id.length > 120
      || seenElementIds.has(element.id)) throw new Error("Invalid or duplicate native visual element ID");
    seenElementIds.add(element.id);
    if (isReferenceImage(element, document.id)) continue;
    const metadata = visualMetadata(element);
    const originalMetadata = metadata && element.id === `visual-${metadata.partId}`;
    if (originalMetadata && metadata.documentId !== document.id) throw new Error("Visual element belongs to another document");
    if (originalMetadata && !knownParts.has(metadata.partId)) {
      const restored = restorableParts?.get(metadata.partId);
      if (!restored) throw new Error("Unknown visual part metadata");
      existingParts.set(metadata.partId, restored);
      knownParts.add(metadata.partId);
    }
    if (originalMetadata) {
      if (byPartId.has(metadata.partId)) throw new Error("Duplicate visual canvas part");
      byPartId.set(metadata.partId, element);
      orderedPartIds.push(metadata.partId);
      continue;
    }
    if (element.id.startsWith("visual-") && knownParts.has(element.id.slice(7))) {
      throw new Error("Existing visual part lost its metadata");
    }
    const partId = nativeVisualPartId(element.id);
    if (byPartId.has(partId)) throw new Error("Duplicate visual canvas part");
    if (knownParts.has(partId)) {
      byPartId.set(partId, element);
      orderedPartIds.push(partId);
    } else {
      additions.push({ id: partId, groupIds: nativeGroupIds(element),
        ...(nativeAngle(element) ? { angle: nativeAngle(element) } : {}),
        role: "decoration", featureIds: [],
        primitive: nativePrimitive(element), style: updatedStyle(undefined, element) });
      knownParts.add(partId);
      orderedPartIds.push(partId);
    }
  }
  const addedParts = new Map(additions.map((part) => [part.id, part]));
  const parts = orderedPartIds.map((partId) => {
    const addition = addedParts.get(partId);
    if (addition) return addition;
    const part = existingParts.get(partId);
    const element = byPartId.get(partId);
    if (!part || !element) throw new Error("Missing visual canvas part");
    return updatedPart(part, element);
  });
  const changed = JSON.stringify(parts) !== JSON.stringify(document.parts);
  const updated: VisualDocument = { ...document, revision: document.revision + (changed ? 1 : 0), parts };
  assertVisualDocument(updated);
  return updated;
}

function nativePrimitive(element: NativeElement): VisualPrimitive {
  const x = numberField(element.x, "x");
  const y = numberField(element.y, "y");
  if (SHAPES.has(String(element.type))) {
    return { kind: "shape", shape: element.type as "rectangle" | "ellipse" | "diamond",
      x, y, width: numberField(element.width, "width"), height: numberField(element.height, "height") };
  }
  if (element.type === "text" && typeof element.text === "string") {
    return { kind: "text", text: element.text, x, y,
      ...(typeof element.fontSize === "number" ? { fontSize: element.fontSize } : {}) };
  }
  if (element.type === "line") {
    const closed = nativeLineIsClosed(element);
    return updatedPrimitive({ kind: "path", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      ...(closed ? { closed: true } : {}) }, element);
  }
  throw new Error("Unsupported native visual element");
}

function nativeLineIsClosed(element: NativeElement): boolean {
  if (!Array.isArray(element.points) || element.points.length < 4) return false;
  const points = element.points;
  if (points.some((point) => !Array.isArray(point) || point.length < 2
    || typeof point[0] !== "number" || !Number.isFinite(point[0])
    || typeof point[1] !== "number" || !Number.isFinite(point[1]))) return false;
  const first = points[0] as number[];
  const last = points.at(-1) as number[];
  return first[0] === last[0] && first[1] === last[1]
    && new Set(points.slice(0, -1).map((point) => `${point[0]},${point[1]}`)).size >= 3;
}

function visualMetadata(element: NativeElement): { documentId: string; partId: string } | null {
  const data = element.customData;
  if (!data || typeof data !== "object") return null;
  const visual = (data as { visual?: unknown }).visual;
  if (!visual || typeof visual !== "object") return null;
  const { documentId, partId } = visual as { documentId?: unknown; partId?: unknown };
  return typeof documentId === "string" && typeof partId === "string" ? { documentId, partId } : null;
}

function updatedPart(part: VisualPart, element: NativeElement): VisualPart {
  const primitive = updatedPrimitive(part.primitive, element);
  const style = updatedStyle(part.style, element);
  const groupIds = nativeGroupIds(element);
  return { ...part, primitive, ...(style ? { style } : {}),
    angle: nativeAngle(element) || undefined,
    ...(groupIds ? { groupIds } : { groupIds: undefined }) };
}

function nativeAngle(element: NativeElement): number {
  return element.angle === undefined ? 0 : numberField(element.angle, "angle");
}

function nativeGroupIds(element: NativeElement): string[] | undefined {
  if (element.groupIds === undefined) return undefined;
  if (!Array.isArray(element.groupIds) || element.groupIds.some((id) =>
    typeof id !== "string" || !id || id.length > 120)) throw new Error("Invalid native visual group IDs");
  return element.groupIds.length ? [...element.groupIds] : undefined;
}

function updatedPrimitive(previous: VisualPrimitive, element: NativeElement): VisualPrimitive {
  const x = numberField(element.x, "x");
  const y = numberField(element.y, "y");
  if (previous.kind === "shape") {
    if (!SHAPES.has(String(element.type))) throw new Error("Unsupported native visual shape");
    return { kind: "shape", shape: element.type as "rectangle" | "ellipse" | "diamond",
      x, y, width: numberField(element.width, "width"), height: numberField(element.height, "height") };
  }
  if (previous.kind === "text") {
    if (element.type !== "text" || typeof element.text !== "string") throw new Error("Invalid native visual text");
    return { kind: "text", text: element.text, x, y,
      ...(typeof element.fontSize === "number" ? { fontSize: element.fontSize } : {}) };
  }
  if (element.type !== "line" || !Array.isArray(element.points)) throw new Error("Invalid native visual path");
  const points = element.points.map((point) => {
    if (!Array.isArray(point) || point.length < 2) throw new Error("Invalid native visual path point");
    return { x: x + numberField(point[0], "point.x"), y: y + numberField(point[1], "point.y") };
  });
  if (previous.closed && points.length > 2
    && points[0].x === points.at(-1)?.x && points[0].y === points.at(-1)?.y) points.pop();
  return { kind: "path", points, ...(previous.closed ? { closed: true } : {}) };
}

function updatedStyle(previous: SceneStyle | undefined, element: NativeElement): SceneStyle | undefined {
  const style: Record<string, unknown> = { ...previous };
  for (const key of STYLE_KEYS) {
    if (key === "roundness" && element[key] === null) {
      delete style.roundness;
      continue;
    }
    if (element[key] !== undefined) style[key] = element[key];
  }
  return Object.keys(style).length ? style as SceneStyle : undefined;
}

function numberField(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`Invalid visual ${field}`);
  return value;
}
