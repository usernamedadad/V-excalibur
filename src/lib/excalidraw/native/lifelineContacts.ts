import type { NativeSkeleton } from './protocol';

type Geometry = Record<string, unknown>;

/** A time-row contact belongs to a visible lifeline, not its participant header.
 * Only adopt a unique, explicitly drawn dashed vertical line under that header. */
export function lifelineContacts(element: NativeSkeleton, targets: Map<string, Geometry>): NativeSkeleton {
  if (element.type !== 'arrow' || element.angle || !element.points || element.points.length !== 2) return element;
  const [first, last] = element.points;
  if (Math.abs(first[1] - last[1]) > 1) return element;
  let result = element;
  for (const side of ['start', 'end'] as const) {
    const reference = element[side], header = reference && targets.get(reference.id);
    if (!header || !['rectangle', 'text'].includes(String(header.type)) || header.angle) continue;
    const point = side === 'start' ? first : last;
    const x = element.x + point[0], y = element.y + point[1];
    const center = Number(header.x) + Number(header.width) / 2;
    const bottom = Number(header.y) + Number(header.height);
    if (y <= bottom + 24 || Math.abs(x - center) > 12) continue;
    const candidates = [...targets.entries()].filter(([, target]) => {
      if (target.type !== 'line' || target.angle || !['dashed', 'dotted'].includes(String(target.strokeStyle))) return false;
      const points = target.points as [number, number][] | undefined;
      if (!points || points.length !== 2) return false;
      const a = [Number(target.x) + points[0][0], Number(target.y) + points[0][1]];
      const b = [Number(target.x) + points[1][0], Number(target.y) + points[1][1]];
      return Math.abs(a[0] - b[0]) < 1 && Math.abs(a[0] - center) <= 2
        && Math.abs(Math.min(a[1], b[1]) - bottom) <= 16
        && y >= Math.min(a[1], b[1]) && y <= Math.max(a[1], b[1]);
    });
    if (candidates.length === 1) result = { ...result, [side]: { id: candidates[0][0] } };
  }
  return result;
}
