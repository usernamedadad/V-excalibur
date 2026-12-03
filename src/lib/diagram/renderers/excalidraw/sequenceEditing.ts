import type { DiagramDocument } from "../../ir/types";

type Element = Record<string, unknown> & {
  id?: string;
  type?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  points?: number[][];
  groupIds?: string[];
  customData?: { autoflow?: { semanticId?: string; role?: string } };
};

export type ParticipantPositions = Map<string, { x: number; y: number }>;

/** Sequence messages attach to lifelines, not to the participant header boundary. */
export function prepareSequenceElements(
  document: DiagramDocument,
  elements: Record<string, unknown>[],
): Record<string, unknown>[] {
  if (document.kind !== "sequence") return elements;
  const edgeIds = new Set(elements.filter((element) => role(element as Element) === "edge")
    .map((element) => String(element.id)));
  return (elements as Element[]).map((element) => {
    const data = element.customData?.autoflow;
    if (data?.role === "edge" && edgeIds.has(element.id || "")) {
      const { start, end, startBinding, endBinding, ...unbound } = element;
      if (start || end || startBinding || endBinding) return { ...unbound, startBinding: null, endBinding: null };
    }
    if (data?.role === "decoration" && element.id?.endsWith("-lifeline-guide") && data.semanticId) {
      const groupIds = [`af-${data.semanticId}-group`.replace(/[^a-zA-Z0-9_-]/g, "-")];
      if (JSON.stringify(element.groupIds) !== JSON.stringify(groupIds)) return { ...element, groupIds };
    }
    const boundElements = element.boundElements as { id?: string }[] | undefined;
    if (boundElements?.some((bound) => bound.id && edgeIds.has(bound.id))) {
      return { ...element, boundElements: boundElements.filter((bound) => !bound.id || !edgeIds.has(bound.id)) };
    }
    return element;
  });
}

export function sequenceParticipantPositions(elements: readonly Record<string, unknown>[]): ParticipantPositions {
  const positions: ParticipantPositions = new Map();
  for (const element of elements as Element[]) {
    const data = element.customData?.autoflow;
    if (data?.role === "node" && data.semanticId && finite(element.x) && finite(element.y)) {
      positions.set(data.semanticId, { x: element.x!, y: element.y! });
    }
  }
  return positions;
}

/** Repair dependent guides and message endpoints after native move/undo/redo. */
export function alignSequenceElements(
  document: DiagramDocument,
  elements: Record<string, unknown>[],
  previous: ParticipantPositions,
): Record<string, unknown>[] {
  if (document.kind !== "sequence" || !previous.size) return elements;
  const edges = new Map(document.semantic.edges.map((edge) => [edge.id, edge]));
  const firstMessageY = Math.min(...(elements as Element[]).filter((element) =>
    element.customData?.autoflow?.role === "edge" && element.points?.length && finite(element.y)
    && validPoint(element.points[0])).map((element) => element.y! + element.points![0][1]));
  const corrections = new Map<string, number>();
  if (Number.isFinite(firstMessageY)) {
    for (const element of elements as Element[]) {
      const data = element.customData?.autoflow;
      const old = data?.semanticId ? previous.get(data.semanticId) : undefined;
      if (data?.role !== "node" || !old || !finite(element.y) || !finite(element.height)
        || (old.x === element.x && old.y === element.y)) continue;
      const maximumY = firstMessageY - element.height! - 16;
      if (element.y! > maximumY) corrections.set(`af-${data.semanticId}-group`.replace(/[^a-zA-Z0-9_-]/g, "-"), maximumY - element.y!);
    }
  }
  const normalized = corrections.size ? (elements as Element[]).map((element) => {
    const correction = element.groupIds?.map((id) => corrections.get(id)).find((value) => value !== undefined);
    return correction !== undefined && finite(element.y)
      ? versioned(element, { y: element.y! + correction }) : element;
  }) : elements;
  const shapes = new Map<string, Element>();
  for (const element of normalized as Element[]) {
    const data = element.customData?.autoflow;
    if (data?.role === "node" && data.semanticId && finite(element.x) && finite(element.width)) {
      shapes.set(data.semanticId, element);
    }
  }
  const moved = new Set([...shapes].filter(([id, shape]) => {
    const old = previous.get(id);
    return old && (old.x !== shape.x || old.y !== shape.y);
  }).map(([id]) => id));
  if (!moved.size) return normalized;
  const labelShift = new Map<string, number>();
  return (normalized as Element[]).map((element) => {
    const data = element.customData?.autoflow;
    if (data?.role === "decoration" && element.id?.endsWith("-activation-guide")) {
      const target = edges.get(data.semanticId || "")?.targetId;
      const shape = target ? shapes.get(target) : undefined;
      if (target && moved.has(target) && shape && finite(shape.width)) {
        return versioned(element, { x: shape.x! + shape.width! / 2 - 6 });
      }
    }
    if (data?.role === "edge" && data.semanticId) {
      const edge = edges.get(data.semanticId);
      if (!edge || (!moved.has(edge.sourceId) && !moved.has(edge.targetId))) return element;
      const source = shapes.get(edge.sourceId);
      const target = shapes.get(edge.targetId);
      if (!source || !target || !finite(source.width) || !finite(target.width)) return element;
      const sourceX = source.x! + source.width! / 2;
      const targetX = target.x! + target.width! / 2;
      if (edge.sourceId === edge.targetId) {
        const oldSource = previous.get(edge.sourceId);
        const delta = oldSource ? source.x! - oldSource.x : 0;
        labelShift.set(edge.id, delta);
        return delta && finite(element.x) ? versioned(element, { x: element.x! + delta }) : element;
      }
      if (element.points?.length !== 2 || !finite(element.x) || !finite(element.y)) return element;
      const [first, last] = element.points;
      if (!validPoint(first) || !validPoint(last)) return element;
      const oldStart = element.x! + first[0];
      const oldEnd = element.x! + last[0];
      labelShift.set(edge.id, ((sourceX - oldStart) + (targetX - oldEnd)) / 2);
      const startY = element.y! + first[1];
      const endY = element.y! + last[1];
      return versioned(element, {
        x: sourceX, y: startY,
        points: [[0, 0], [targetX - sourceX, endY - startY]],
        width: Math.max(1, Math.abs(targetX - sourceX)),
        height: Math.max(1, Math.abs(endY - startY)),
        startBinding: null, endBinding: null,
      });
    }
    if (data?.role === "edge-label" && data.semanticId && finite(element.x)) {
      const shift = labelShift.get(data.semanticId) || 0;
      if (shift) return versioned(element, { x: element.x! + shift });
    }
    return element;
  });
}

function role(element: Element): string | undefined { return element.customData?.autoflow?.role; }
function finite(value: unknown): value is number { return typeof value === "number" && Number.isFinite(value); }
function validPoint(point: number[]): boolean { return point.length >= 2 && finite(point[0]) && finite(point[1]); }
function versioned(element: Element, patch: Record<string, unknown>): Element {
  return { ...element, ...patch, version: Number(element.version || 0) + 1,
    versionNonce: Math.floor(Math.random() * 0x7fffffff) };
}
