import type { Point, Rect } from "./types";

const EPSILON = 0.001;

export function rectArea(rect: Rect): number {
  return Math.max(0, rect.width) * Math.max(0, rect.height);
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width - EPSILON &&
    a.x + a.width > b.x + EPSILON &&
    a.y < b.y + b.height - EPSILON &&
    a.y + a.height > b.y + EPSILON
  );
}

export function containsRect(container: Rect, child: Rect): boolean {
  return (
    child.x >= container.x - EPSILON &&
    child.y >= container.y - EPSILON &&
    child.x + child.width <= container.x + container.width + EPSILON &&
    child.y + child.height <= container.y + container.height + EPSILON
  );
}

export function segmentIntersectsRectInterior(start: Point, end: Point, rect: Rect): boolean {
  const inner: Rect = {
    x: rect.x + EPSILON,
    y: rect.y + EPSILON,
    width: Math.max(0, rect.width - EPSILON * 2),
    height: Math.max(0, rect.height - EPSILON * 2),
  };
  if (inner.width === 0 || inner.height === 0) return false;

  let min = 0;
  let max = 1;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const boundaries: [number, number][] = [
    [-dx, start.x - inner.x],
    [dx, inner.x + inner.width - start.x],
    [-dy, start.y - inner.y],
    [dy, inner.y + inner.height - start.y],
  ];

  for (const [p, q] of boundaries) {
    if (Math.abs(p) < EPSILON && q < 0) return false;
    if (Math.abs(p) < EPSILON) continue;
    const ratio = q / p;
    if (p < 0) min = Math.max(min, ratio);
    else max = Math.min(max, ratio);
    if (min > max) return false;
  }
  return max >= 0 && min <= 1;
}

function orientation(a: Point, b: Point, c: Point): number {
  return (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y);
}

function samePoint(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < EPSILON && Math.abs(a.y - b.y) < EPSILON;
}

export function segmentsCross(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  if (samePoint(a1, b1) || samePoint(a1, b2) || samePoint(a2, b1) || samePoint(a2, b2)) {
    return false;
  }
  const o1 = orientation(a1, a2, b1);
  const o2 = orientation(a1, a2, b2);
  const o3 = orientation(b1, b2, a1);
  const o4 = orientation(b1, b2, a2);
  return o1 * o2 < -EPSILON && o3 * o4 < -EPSILON;
}

export function sceneBounds(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null;
  const minX = Math.min(...rects.map((rect) => rect.x));
  const minY = Math.min(...rects.map((rect) => rect.y));
  const maxX = Math.max(...rects.map((rect) => rect.x + rect.width));
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
