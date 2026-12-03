import type { SceneElement } from "../native/design";
import { libraryInstanceId } from "./instantiate";

type Box = { x: number; y: number; right: number; bottom: number };
type MeasureBounds = (element: SceneElement) => readonly [number, number, number, number];
function box(element: SceneElement): Box | undefined {
  if (element.isDeleted || element.opacity === 0 || element.angle) return;
  const values = [element.x, element.y, element.width, element.height].map(Number);
  if (!values.every(Number.isFinite) || values[2] <= 0 || values[3] <= 0) return;
  return { x: values[0], y: values[1], right: values[0] + values[2], bottom: values[1] + values[3] };
}
const intersects = (a: Box, b: Box, gap = 0) => a.x < b.right + gap && b.x < a.right + gap
  && a.y < b.bottom + gap && b.y < a.bottom + gap;
const contains = (outer: Box, inner: Box) => outer.x <= inner.x && outer.y <= inner.y
  && outer.right >= inner.right && outer.bottom >= inner.bottom;

function lineCrosses(element: SceneElement, area: Box) {
  if (element.angle || element.elbowed || element.roundness || !Array.isArray(element.points)) return false;
  const points = (element.points as number[][]).map(([x, y]) => [Number(element.x) + x, Number(element.y) + y]);
  return points.slice(1).some((end, index) => {
    const start = points[index];
    let enter = 0, leave = 1;
    for (const [a, b, min, max] of [[start[0], end[0], area.x, area.right], [start[1], end[1], area.y, area.bottom]]) {
      const distance = b - a;
      if (Math.abs(distance) < 1e-9) { if (a <= min || a >= max) return false; continue; }
      const first = (min - a) / distance, last = (max - a) / distance;
      enter = Math.max(enter, Math.min(first, last)); leave = Math.min(leave, Math.max(first, last));
      if (enter >= leave) return false;
    }
    return leave > enter;
  });
}

/** Move only newly generated/changed free captions that collide with native artwork. */
export function placeLibraryCaptions(elements: SceneElement[], editableIds: ReadonlySet<string>, measureBounds?: MeasureBounds): SceneElement[] {
  const result = [...elements];
  const cache = new WeakMap<SceneElement, Box | undefined>();
  const occupiedBox = (element: SceneElement): Box | undefined => {
    if (cache.has(element)) return cache.get(element);
    let area = box(element);
    if (measureBounds && !element.isDeleted && element.opacity !== 0) {
      const [x, y, right, bottom] = measureBounds(element);
      area = [x, y, right, bottom].every(Number.isFinite) && right >= x && bottom >= y && (right > x || bottom > y)
        ? { x, y, right, bottom } : undefined;
    }
    cache.set(element, area);
    return area;
  };
  const artwork = elements.filter(element => libraryInstanceId(element)
    && libraryInstanceId(element) !== element.id && occupiedBox(element));
  if (!artwork.length) return elements;
  for (let index = 0; index < result.length; index++) {
    const caption = result[index], original = box(caption);
    if (caption.type !== "text" || caption.containerId || caption.locked || libraryInstanceId(caption)
      || !editableIds.has(caption.id) || !original) continue;
    const hits = artwork.filter(part => intersects(original, occupiedBox(part)!));
    if (!hits.length) continue;
    const instances = new Set(hits.map(libraryInstanceId));
    const parts = elements.filter(element => instances.has(libraryInstanceId(element)) && element.id !== libraryInstanceId(element));
    const bounds = parts.flatMap(element => { const value = occupiedBox(element); return value ? [value] : []; });
    if (!bounds.length) continue;
    const asset: Box = { x: Math.min(...bounds.map(value => value.x)), y: Math.min(...bounds.map(value => value.y)),
      right: Math.max(...bounds.map(value => value.right)), bottom: Math.max(...bounds.map(value => value.bottom)) };
    const regions = elements.filter(element => ["rectangle", "frame"].includes(element.type) && !libraryInstanceId(element))
      .flatMap(element => { const value = box(element); return value && contains(value, asset) && contains(value, original) ? [{ id: element.id, box: value }] : []; });
    const region = regions.sort((a, b) => (a.box.right - a.box.x) * (a.box.bottom - a.box.y)
      - (b.box.right - b.box.x) * (b.box.bottom - b.box.y))[0]?.box;
    const regionIds = new Set(regions.map(value => value.id));
    const width = original.right - original.x, height = original.bottom - original.y;
    const gap = Math.max(6, Math.min(12, Number(caption.fontSize || 20) * 0.3));
    const candidates = [
      ...[0, 1, 2].map(row => ({ x: original.x, y: asset.bottom + gap + row * (height + gap) })),
      { x: asset.right + gap, y: original.y },
      { x: asset.x - width - gap, y: original.y },
      { x: original.x, y: asset.y - height - gap },
    ].sort((a, b) => Math.hypot(a.x - original.x, a.y - original.y) - Math.hypot(b.x - original.x, b.y - original.y));
    const clear = (candidate: { x: number; y: number }) => {
      const area = { ...candidate, right: candidate.x + width, bottom: candidate.y + height };
      if (Math.hypot(candidate.x - original.x, candidate.y - original.y) > 160 || (region && !contains(region, area))) return false;
      return !result.some(element => {
        if (element.id === caption.id || element.isDeleted || element.opacity === 0 || regionIds.has(element.id)) return false;
        if (["line", "arrow"].includes(element.type) && !element.angle && !element.elbowed
          && !element.roundness && Array.isArray(element.points)) return lineCrosses(element, area);
        if (element.type !== "text" && element.strokeColor === "transparent" && element.backgroundColor === "transparent") return false;
        const occupied = occupiedBox(element);
        return occupied ? intersects(area, occupied, element.type === "text" ? 2 : 0) : false;
      });
    };
    const position = candidates.find(clear);
    if (position) result[index] = { ...caption, ...position };
  }
  return result;
}
