type Element = { type: string; [key: string]: unknown };
type Point = [number, number];

export function isClosedOutline(element: Element): boolean {
  if (element.type !== 'line' || element.angle || !Array.isArray(element.points) || element.points.length < 4) return false;
  const points = element.points as Point[];
  if (!points.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))) return false;
  const first = points[0], last = points.at(-1)!;
  if (Math.hypot(first[0] - last[0], first[1] - last[1]) > .01) return false;
  const area = points.slice(1).reduce((sum, point, i) => sum + points[i][0] * point[1] - point[0] * points[i][1], 0);
  return Math.abs(area) > 1;
}

export function hasConnectionOutline(element: Element): boolean {
  return ['rectangle', 'ellipse', 'diamond', 'text', 'library'].includes(element.type) || isClosedOutline(element);
}

/** Contact a drawn polygon's actual contour, not the centre of its bounding box.
 * The SDK retains this as positional geometry because it cannot bind to lines. */
export function closedOutlinePort(element: Element, side: 'left' | 'right' | 'top' | 'bottom'): Point {
  const points = (element.points as Point[]).map(([x, y]): Point => [Number(element.x) + x, Number(element.y) + y]);
  const axis = side === 'left' || side === 'right' ? 0 : 1, cross = axis === 0 ? 1 : 0;
  const level = (Math.min(...points.map(point => point[cross])) + Math.max(...points.map(point => point[cross]))) / 2;
  const hits = points.slice(1).flatMap((b, i) => {
    const a = points[i], span = b[cross] - a[cross];
    if (!span) return [];
    const fraction = (level - a[cross]) / span;
    return fraction < 0 || fraction > 1 ? [] : [a[axis] + fraction * (b[axis] - a[axis])];
  });
  if (!hits.length) throw new Error(`闭合轮廓 ${String(element.id)} 缺少可用端口`);
  const value = side === 'left' || side === 'top' ? Math.min(...hits) : Math.max(...hits);
  return axis === 0 ? [value, level] : [level, value];
}
