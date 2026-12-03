type Binding = { elementId: string; fixedPoint?: [number, number]; [key: string]: unknown };

type Element = Record<string, unknown> & {
  id?: string;
  type?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  points?: number[][];
  elbowed?: boolean;
  fixedSegments?: unknown;
  startBinding?: Binding | null;
  endBinding?: Binding | null;
  customData?: { autoflow?: { role?: string; routeMode?: string } };
};

/** Keep generated orthogonal routes attached through Excalidraw's native undo/redo. */
export function stabilizeOrthogonalArrows(elements: Record<string, unknown>[]): Record<string, unknown>[] {
  const typed = elements as Element[];
  const byId = new Map(typed.filter((element) => element.id).map((element) => [element.id!, element]));
  let changed = false;
  const stabilized = typed.map((element) => {
    const compiled = ["compiled-tree", "compiled-orthogonal"].includes(element.customData?.autoflow?.routeMode ?? "");
    if (element.type !== "arrow" || element.elbowed && (element.fixedSegments !== undefined || !compiled)
      || element.customData?.autoflow?.role !== "edge"
      || !element.startBinding?.elementId || !element.endBinding?.elementId
      || element.startBinding.elementId === element.endBinding.elementId
      || !orthogonalPoints(element.points) || !Number.isFinite(element.x) || !Number.isFinite(element.y)) return element;

    const start = byId.get(element.startBinding.elementId);
    const end = byId.get(element.endBinding.elementId);
    if (!validBindableShape(start) || !validBindableShape(end)) return element;
    const first = element.points![0];
    const last = element.points![element.points!.length - 1];
    changed = true;
    return {
      ...element,
      elbowed: true,
      roundness: null,
      // Native history rebinding reroutes every unfixed elbow, even when its
      // endpoint shapes did not move. Preserve the compiled interior corridors;
      // endpoint segments remain free to follow native node drags.
      fixedSegments: element.points!.slice(2, -1).map((end, offset) => ({
        index: offset + 2, start: [...element.points![offset + 1]], end: [...end],
      })),
      startBinding: { ...element.startBinding, fixedPoint: anchor(element, first, start) },
      endBinding: { ...element.endBinding, fixedPoint: anchor(element, last, end) },
    };
  });
  return changed ? stabilized : elements;
}

function orthogonalPoints(points?: number[][]): boolean {
  // Straight orthogonal generated arrows need fixed anchors too: native bulk
  // move/undo can otherwise rebind them to an adjacent node in a dense scene.
  if (!points || points.length < 2) return false;
  if (!points.every((point) => point.length >= 2 && point.slice(0, 2).every(Number.isFinite))) return false;
  return points.slice(1).every((point, index) => {
    const previous = points[index];
    return Math.abs(point[0] - previous[0]) <= 1 || Math.abs(point[1] - previous[1]) <= 1;
  });
}

function validBindableShape(element?: Element): element is Element & {
  x: number; y: number; width: number; height: number;
} {
  return Boolean(element && ["rectangle", "ellipse", "diamond"].includes(element.type || "")
    && Number.isFinite(element.x) && Number.isFinite(element.y)
    && Number.isFinite(element.width) && Number.isFinite(element.height)
    && element.width! > 0 && element.height! > 0);
}

function anchor(arrow: Element & { x?: number; y?: number }, point: number[], shape: {
  x: number; y: number; width: number; height: number;
}): [number, number] {
  return [
    clamp((arrow.x! + point[0] - shape.x) / shape.width),
    clamp((arrow.y! + point[1] - shape.y) / shape.height),
  ];
}

function clamp(value: number) { return Math.max(0, Math.min(1, value)); }
