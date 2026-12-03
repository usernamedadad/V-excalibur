import type { SceneElement } from './design';
import { libraryInstanceId } from '../library/catalog';
import { pathHits, pathPoints, type Box } from './pathGeometry';

type Occupied = Box & { id: string; ids: Set<string> };
const intersects = (a: Box, b: Box, gap = 0) => a.x < b.right + gap && a.right > b.x - gap && a.y < b.bottom + gap && a.bottom > b.y - gap;
const contains = (a: Box, b: Box, pad = 0) => b.x >= a.x + pad && b.y >= a.y + pad && b.right <= a.right - pad && b.bottom <= a.bottom - pad;
const area = (b: Box) => (b.right - b.x) * (b.bottom - b.y);
function box(element: SceneElement): Box | undefined {
  if (element.isDeleted || element.opacity === 0 || element.angle) return;
  // A native line's origin is its first vertex, not its upper-left bounds.
  // restoreElements can normalize a bottom vertex to [0,0], leaving negative
  // coordinates for the rest of an illustration. Its width/height lose that offset.
  if (element.type === 'line' && Array.isArray(element.points)) {
    const points = pathPoints(element);
    if (!points?.length || !points.flat().every(Number.isFinite)) return;
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
  }
  const [x, y, w, h] = ['x', 'y', 'width', 'height'].map(key => Number(element[key]));
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return;
  return { x, y, right: x + w, bottom: y + h };
}
export function subjectArtwork(scene: SceneElement[]): Occupied[] {
  const groups = new Map<string, SceneElement[]>();
  const labels = new Map<string, SceneElement[]>();
  scene.forEach(element => {
    if (element.type === 'text' && element.containerId) {
      const owner = String(element.containerId);
      labels.set(owner, [...labels.get(owner) || [], element]);
    }
  });
  scene.forEach(element => (element.groupIds as string[] || []).forEach(id => groups.set(id, [...(groups.get(id) || []), element])));
  const art: Occupied[] = scene.flatMap(element => {
    const bounds = box(element);
    return bounds && libraryInstanceId(element) === element.id
      ? [{ ...bounds, id: element.id, ids: new Set(scene.filter(part => libraryInstanceId(part) === element.id).map(part => part.id)) }] : [];
  });
  groups.forEach((members, id) => {
    if (members.length > 30 || members.some(element => element.type === 'arrow' || libraryInstanceId(element)
      || (element.boundElements as { type: string }[] || []).some(bound => bound.type === 'arrow'))) return;
    const parts = members.filter(element => ['rectangle', 'ellipse', 'diamond', 'line'].includes(element.type));
    // Binding text completes an existing illustration; it must not promote a
    // single nested labeled shape into a second competing artwork candidate.
    const originalBounds = members.filter(element => parts.includes(element)
      || element.type === 'text' && !element.containerId).flatMap(element => { const b = box(element); return b ? [b] : []; });
    if (!parts.length || originalBounds.length < 2) return;
    // SDK-owned captions need not repeat their host's groupIds. They remain
    // part of that illustration for both collision checks and movement.
    const complete = [...new Map([...members, ...parts.flatMap(part => labels.get(part.id) || [])]
      .map(element => [element.id, element])).values()];
    // A grouped caption moves with its sketch. Its measured footprint must
    // participate too, otherwise fitting the strokes pushes the words onto
    // the card's separate SDK-owned business label.
    const measured = complete.filter(element => parts.includes(element)
      || element.type === 'text' && (!element.containerId || parts.some(part => part.id === element.containerId)));
    const bounds = measured.flatMap(element => { const b = box(element); return b ? [b] : []; });
    if (bounds.length < 2) return;
    const b = { x: Math.min(...bounds.map(b => b.x)), y: Math.min(...bounds.map(b => b.y)),
      right: Math.max(...bounds.map(b => b.right)), bottom: Math.max(...bounds.map(b => b.bottom)) };
    if (b.right - b.x > 300 || b.bottom - b.y > 300) return;
    art.push({ ...b, id, ids: new Set(complete.map(element => element.id)) });
  });
  return art;
}

/** Local free-caption placement in NEW scenes. No relayout, resizing, deletion or
 * interpretation of illustration strokes. Bound labels remain SDK-owned. */
export function coordinateSubjectCaptions(scene: SceneElement[]): SceneElement[] {
  const result = [...scene], artwork = subjectArtwork(scene);
  const boxes = new Map(scene.flatMap(element => { const b = box(element); return b ? [[element.id, b] as const] : []; }));
  const owners = scene.filter(element => ['rectangle', 'frame'].includes(element.type) && !libraryInstanceId(element) && boxes.has(element.id));
  const texts = scene.filter(element => element.type === 'text' && !element.containerId && !element.locked
    && !libraryInstanceId(element) && boxes.has(element.id));
  const lines = scene.filter(element => ['arrow', 'line'].includes(element.type) && !libraryInstanceId(element));
  // Small captions yield before large scene headings. Stable order across previews.
  texts.sort((a, b) => Number(a.fontSize) - Number(b.fontSize) || a.id.localeCompare(b.id));
  for (const original of texts) {
    const current = result.find(element => element.id === original.id)!, bounds = boxes.get(current.id)!;
    // Text intentionally inside its own grouped artwork is not a caption.
    if (artwork.some(art => art.ids.has(current.id) && contains(art, bounds))) continue;
    const owner = owners.map(element => boxes.get(element.id)!).filter(b => contains(b, bounds) && area(b) > area(bounds) * 1.3)
      .sort((a, b) => area(a) - area(b))[0];
    const obstacles: Occupied[] = [
      ...result.filter(element => element.type === 'text' && element.id !== current.id).flatMap(element => {
        const b = boxes.get(element.id); return b ? [{ ...b, id: element.id, ids: new Set([element.id]) }] : [];
      }), ...artwork,
    ];
    const hit = (b: Box) => obstacles.filter(other => intersects({ x: b.x + 2, y: b.y + 2, right: b.right - 2, bottom: b.bottom - 2 }, other));
    const collisions = hit(bounds);
    if (!collisions.length) continue;
    const width = bounds.right - bounds.x, height = bounds.bottom - bounds.y, gap = 8;
    const candidates = collisions.flatMap(other => [
      { x: bounds.x, y: other.bottom + gap }, { x: bounds.x, y: other.y - height - gap },
      { x: other.right + gap, y: bounds.y }, { x: other.x - width - gap, y: bounds.y },
    ]);
    if (owner) candidates.push({ x: owner.x + 12, y: owner.y + 12 }, { x: owner.right - width - 12, y: owner.y + 12 },
      { x: bounds.x, y: owner.bottom - height - 12 });
    candidates.sort((a, b) => Math.hypot(a.x - bounds.x, a.y - bounds.y) - Math.hypot(b.x - bounds.x, b.y - bounds.y));
    const position = candidates.find(point => {
      const b = { ...point, right: point.x + width, bottom: point.y + height };
      if (Math.hypot(point.x - bounds.x, point.y - bounds.y) > 160 || (owner && !contains(owner, b, 6)) || hit(b).length) return false;
      // Do not place a caption over another subject or introduce a line crossing.
      if (owners.some(element => {
        const other = boxes.get(element.id)!;
        return other !== owner && !contains(other, bounds) && !contains(other, b) && intersects(b, other);
      })) return false;
      return !lines.some(line => {
        if ((line.groupIds as string[] || []).some(group => (current.groupIds as string[] || []).includes(group))) return false;
        const path = pathPoints(line);
        return path && pathHits(path, { ...b, id: current.id, element: current, kind: 'text' });
      });
    });
    if (!position) continue;
    const index = result.findIndex(element => element.id === current.id);
    result[index] = { ...current, ...position };
    boxes.set(current.id, { ...position, right: position.x + width, bottom: position.y + height });
  }
  return result;
}
