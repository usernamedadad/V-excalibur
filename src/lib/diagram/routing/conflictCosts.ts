import type { LayoutPoint } from "../layout/types";
import { manhattanDistance } from "./geometry";
import { routingCall } from "./profile";
import type { RoutingOptions } from "./types";

const BEND_PENALTY = 24;
export function pathCost(points: LayoutPoint[]): number {
  return points.slice(0, -1).reduce((sum, point, index) => sum + manhattanDistance(point, points[index + 1]), 0) +
    Math.max(0, points.length - 2) * BEND_PENALTY;
}

/** Scoped to ONE search: occupied paths and penalties cannot change during it. */
export function createConflictCosts(occupiedPaths: LayoutPoint[][], options: RoutingOptions) {
  const segments = new Map<string, number>();
  const segment = routingCall("segmentConflictLookup", (start: LayoutPoint, end: LayoutPoint): number => {
    // Directed keys preserve even non-orthogonal/degenerate legacy behavior.
    const key = `${start.x},${start.y}|${end.x},${end.y}`;
    const cached = segments.get(key);
    if (cached !== undefined) return cached;
    const value = segmentConflictCost(start, end, occupiedPaths, options);
    segments.set(key, value);
    return value;
  });
  const path = routingCall("pathConflictCost", (points: LayoutPoint[]) =>
    points.slice(0, -1).reduce((sum, point, index) => sum + segment(point, points[index + 1]), 0));
  const candidate = routingCall("candidateCost", (points: LayoutPoint[]) => pathCost(points) + path(points));
  return { segment, path, candidate };
}
export type ConflictCosts = ReturnType<typeof createConflictCosts>;

export const pathConflictCost = routingCall("pathConflictCost", function (
  points: LayoutPoint[], occupiedPaths: LayoutPoint[][], options: RoutingOptions,
): number {
  return points.slice(0, -1).reduce((sum, point, index) =>
    sum + segmentConflictCost(point, points[index + 1], occupiedPaths, options), 0);
});

export const segmentConflictCost = routingCall("segmentConflictCost", function (
  start: LayoutPoint, end: LayoutPoint, occupiedPaths: LayoutPoint[][], options: RoutingOptions,
): number {
  const crossingPenalty = options.crossingPenalty ?? 480;
  const sharedPenalty = options.sharedChannelPenalty ?? 60;
  let crossings = 0;
  let shared = 0;
  for (const path of occupiedPaths) {
    for (let index = 0; index < path.length - 1; index += 1) {
      const otherStart = path[index];
      const otherEnd = path[index + 1];
      if (segmentsProperlyCross(start, end, otherStart, otherEnd)) crossings += 1;
      if (segmentsOverlap(start, end, otherStart, otherEnd)) shared += 1;
    }
  }
  return crossings * crossingPenalty + shared * sharedPenalty;
});

export function segmentsProperlyCross(
  firstStart: LayoutPoint, firstEnd: LayoutPoint, secondStart: LayoutPoint, secondEnd: LayoutPoint,
): boolean {
  const firstHorizontal = firstStart.y === firstEnd.y;
  const secondHorizontal = secondStart.y === secondEnd.y;
  if (firstHorizontal === secondHorizontal) return false;
  const horizontalStart = firstHorizontal ? firstStart : secondStart;
  const horizontalEnd = firstHorizontal ? firstEnd : secondEnd;
  const verticalStart = firstHorizontal ? secondStart : firstStart;
  const verticalEnd = firstHorizontal ? secondEnd : firstEnd;
  const x = verticalStart.x;
  const y = horizontalStart.y;
  return x > Math.min(horizontalStart.x, horizontalEnd.x)
    && x < Math.max(horizontalStart.x, horizontalEnd.x)
    && y > Math.min(verticalStart.y, verticalEnd.y)
    && y < Math.max(verticalStart.y, verticalEnd.y);
}

function segmentsOverlap(
  firstStart: LayoutPoint, firstEnd: LayoutPoint, secondStart: LayoutPoint, secondEnd: LayoutPoint,
): boolean {
  if (firstStart.x === firstEnd.x && secondStart.x === secondEnd.x && firstStart.x === secondStart.x) {
    return rangesOverlap(firstStart.y, firstEnd.y, secondStart.y, secondEnd.y);
  }
  if (firstStart.y === firstEnd.y && secondStart.y === secondEnd.y && firstStart.y === secondStart.y) {
    return rangesOverlap(firstStart.x, firstEnd.x, secondStart.x, secondEnd.x);
  }
  return false;
}

function rangesOverlap(firstStart: number, firstEnd: number, secondStart: number, secondEnd: number): boolean {
  const overlap = Math.min(Math.max(firstStart, firstEnd), Math.max(secondStart, secondEnd))
    - Math.max(Math.min(firstStart, firstEnd), Math.min(secondStart, secondEnd));
  return overlap > 0;
}
