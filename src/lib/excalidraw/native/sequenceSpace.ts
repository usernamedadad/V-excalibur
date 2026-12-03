import type { SceneElement } from './design';

type Point = [number, number];
const pointsOf = (element: SceneElement): Point[] => (element.points as Point[] || [])
  .map(([x, y]) => [Number(element.x) + x, Number(element.y) + y]);

/** Only an explicitly titled sequence scene with multiple header-backed lifelines.
 * Preserve time rows and participants; do not infer message order or delete edges. */
export function coordinateSequenceSpace(elements: SceneElement[], title: string): { elements: SceneElement[]; messageIds: Set<string> } {
  const messageIds = new Set<string>();
  if (!/时序|序列图|sequence/i.test(title)) return { elements, messageIds };
  const lines = elements.filter(element => {
    if (element.type !== 'line' || element.angle || !['dashed', 'dotted'].includes(String(element.strokeStyle))) return false;
    const points = pointsOf(element);
    if (points.length !== 2 || Math.abs(points[0][0] - points[1][0]) > 1 || points[1][1] - points[0][1] < 80) return false;
    return elements.some(header => header.type === 'rectangle' && !header.angle
      && Math.abs(Number(header.x) + Number(header.width) / 2 - points[0][0]) < 12
      && Math.abs(Number(header.y) + Number(header.height) - points[0][1]) < 18);
  });
  if (lines.length < 2) return { elements, messageIds };
  const columns = lines.map(line => pointsOf(line)[0][0]);
  const messages = elements.filter(element => {
    if (element.type !== 'arrow' || element.angle) return false;
    const points = pointsOf(element);
    if (points.length !== 2 || Math.abs(points[0][1] - points[1][1]) > 2) return false;
    const touches = points.every(point => columns.some(x => Math.abs(x - point[0]) < 16));
    if (touches) messageIds.add(element.id);
    return touches;
  });
  if (!messages.length) return { elements, messageIds };
  const bottom = Math.max(...messages.flatMap(message => pointsOf(message).map(point => point[1]))) + 32;
  const fragments = elements.filter(element => element.type === 'rectangle' && !element.angle
    && element.strokeStyle === 'dashed' && Number(element.height) > 60
    && columns.some(x => x >= Number(element.x) && x <= Number(element.x) + Number(element.width)));
  const backgrounds = new Set(fragments.map(element => element.id));
  const lifeIds = new Set(lines.map(line => line.id));
  const ordered = [...fragments.sort((a, b) => Number(b.width) * Number(b.height) - Number(a.width) * Number(a.height)),
    ...elements.filter(element => !backgrounds.has(element.id))];
  return { messageIds, elements: ordered.map(element => {
    const copy = { ...element, index: undefined };
    if (!lifeIds.has(element.id) || pointsOf(element)[1][1] >= bottom) return copy;
    const points = element.points as Point[];
    return { ...copy, height: bottom - Number(element.y),
      points: [points[0], [points[1][0], bottom - Number(element.y)]] };
  }) };
}
