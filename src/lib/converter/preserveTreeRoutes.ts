type Element = Record<string, unknown> & {
  id?: string; x?: number; y?: number; width?: number; height?: number;
  type?: string; points?: number[][]; versionNonce?: number;
  start?: { id?: string }; end?: { id?: string };
  startBinding?: Record<string, unknown> & { elementId?: string };
  endBinding?: Record<string, unknown> & { elementId?: string };
  customData?: { autoflow?: { role?: string; routeMode?: string } };
};

/** Skeleton conversion guesses bindings and can silently replace compiler ports.
 * Restore only routes explicitly owned by the new compiler, never saved edits.
 */
export function preserveTreeRoutes(elements: Element[], skeleton: Element[]): Element[] {
  const sourceById = new Map(skeleton.map(element => [element.id, element]));
  const nativeById = new Map(elements.map(element => [element.id, element]));
  return elements.map(element => {
    const source = sourceById.get(element.id);
    if (!source || source.versionNonce !== undefined || source.type !== "arrow"
      || !["compiled-tree", "compiled-orthogonal"].includes(source.customData?.autoflow?.routeMode || "")
      || source.customData?.autoflow?.role !== "edge" || !validPoints(source)) return element;
    const start = nativeById.get(source.start?.id);
    const end = nativeById.get(source.end?.id);
    if (!validShape(start) || !validShape(end) || start.id === end.id) return element;
    const points = source.points!.map(point => [...point]);
    return { ...element, x: source.x, y: source.y, width: source.width, height: source.height,
      points, elbowed: true, roundness: null,
      startBinding: { ...element.startBinding, elementId: start.id, focus: 0, gap: 1,
        fixedPoint: anchor(source, points[0], start) },
      endBinding: { ...element.endBinding, elementId: end.id, focus: 0, gap: 1,
        fixedPoint: anchor(source, points.at(-1)!, end) } };
  });
}

function validPoints(element: Element): boolean {
  const points = element.points;
  return Number.isFinite(element.x) && Number.isFinite(element.y)
    && Number.isFinite(element.width) && Number.isFinite(element.height)
    && Boolean(points && points.length >= 2 && points.every(point =>
      point.length >= 2 && point.slice(0, 2).every(Number.isFinite))
      && points.slice(1).every((point, index) =>
        point[0] === points[index][0] || point[1] === points[index][1]));
}

function validShape(element?: Element): element is Element & { x: number; y: number; width: number; height: number } {
  return Boolean(element && ["rectangle", "ellipse", "diamond"].includes(element.type || "")
    && [element.x, element.y, element.width, element.height].every(Number.isFinite)
    && element.width! > 0 && element.height! > 0);
}

function anchor(arrow: Element, point: number[], shape: { x: number; y: number; width: number; height: number }) {
  const clamp = (value: number) => Math.max(0, Math.min(1, value));
  return [clamp((arrow.x! + point[0] - shape.x) / shape.width),
    clamp((arrow.y! + point[1] - shape.y) / shape.height)];
}
