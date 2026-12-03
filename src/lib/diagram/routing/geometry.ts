import type { LayoutPoint } from "../layout/types";

export interface RoutingRect extends LayoutPoint {
  width: number;
  height: number;
}

const EPSILON = 0.001;

export function expandRect(rect: RoutingRect, amount: number): RoutingRect {
  return {
    x: rect.x - amount,
    y: rect.y - amount,
    width: rect.width + amount * 2,
    height: rect.height + amount * 2,
  };
}

export function pointInsideRect(point: LayoutPoint, rect: RoutingRect): boolean {
  return point.x > rect.x + EPSILON && point.x < rect.x + rect.width - EPSILON &&
    point.y > rect.y + EPSILON && point.y < rect.y + rect.height - EPSILON;
}

export function segmentHitsRect(start: LayoutPoint, end: LayoutPoint, rect: RoutingRect): boolean {
  if (start.x !== end.x && start.y !== end.y) return true;
  if (start.x === end.x) {
    if (start.x <= rect.x + EPSILON || start.x >= rect.x + rect.width - EPSILON) return false;
    const minY = Math.min(start.y, end.y);
    const maxY = Math.max(start.y, end.y);
    return maxY > rect.y + EPSILON && minY < rect.y + rect.height - EPSILON;
  }
  if (start.y <= rect.y + EPSILON || start.y >= rect.y + rect.height - EPSILON) return false;
  const minX = Math.min(start.x, end.x);
  const maxX = Math.max(start.x, end.x);
  return maxX > rect.x + EPSILON && minX < rect.x + rect.width - EPSILON;
}

export function pathHitsObstacles(points: LayoutPoint[], obstacles: RoutingRect[]): boolean {
  return points.slice(0, -1).some((point, index) =>
    obstacles.some((obstacle) => segmentHitsRect(point, points[index + 1], obstacle)));
}

export function isOrthogonalPath(points: LayoutPoint[]): boolean {
  return points.length >= 2 && points.slice(0, -1)
    .every((point, index) => point.x === points[index + 1].x || point.y === points[index + 1].y);
}

export function simplifyOrthogonalPath(points: LayoutPoint[]): LayoutPoint[] {
  const unique = points.filter((point, index) => index === 0 || !samePoint(point, points[index - 1]));
  return unique.filter((point, index) => {
    if (index === 0 || index === unique.length - 1) return true;
    const previous = unique[index - 1];
    const next = unique[index + 1];
    return !(previous.x === point.x && point.x === next.x) && !(previous.y === point.y && point.y === next.y);
  });
}

export function manhattanDistance(left: LayoutPoint, right: LayoutPoint): number {
  return Math.abs(left.x - right.x) + Math.abs(left.y - right.y);
}

export function samePoint(left: LayoutPoint, right: LayoutPoint): boolean {
  return Math.abs(left.x - right.x) < EPSILON && Math.abs(left.y - right.y) < EPSILON;
}
