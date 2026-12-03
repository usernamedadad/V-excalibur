import { measureTextBlock, type TextBlockMeasurement } from "../layout/textMetrics";
import type { LayoutPoint } from "../layout/types";
import { pathHitsObstacles, type RoutingRect } from "./geometry";

const OFFSETS = [0, 12, -12, 24, -24, 36, -36, 48, -48];
type Segment = { start: LayoutPoint; end: LayoutPoint; length: number };

export function placeEdgeLabel(
  text: string | undefined,
  points: LayoutPoint[],
  obstacles: RoutingRect[],
  measured?: TextBlockMeasurement,
): { x: number; y: number; width: number; height: number } | undefined {
  if (!text || points.length < 2) return undefined;
  const metrics = measured ?? measureTextBlock(text, { fontSize: 13, maxWidth: 180 });
  const segments = points.slice(0, -1).map((start, index) => ({
    start,
    end: points[index + 1],
    length: Math.abs(start.x - points[index + 1].x) + Math.abs(start.y - points[index + 1].y),
  })).sort((left, right) => right.length - left.length);
  const candidates: { bounds: RoutingRect; collisionArea: number }[] = [];

  for (const segment of segments) {
    const horizontal = segment.start.y === segment.end.y;
    for (const fraction of [0.5, 1 / 3, 2 / 3]) {
      const anchor = {
        x: segment.start.x + (segment.end.x - segment.start.x) * fraction,
        y: segment.start.y + (segment.end.y - segment.start.y) * fraction,
      };
      for (const offset of OFFSETS) {
        const bounds = {
          x: anchor.x - metrics.width / 2 + (horizontal ? 0 : offset),
          y: anchor.y - metrics.height / 2 + (horizontal ? offset : 0),
          width: metrics.width,
          height: metrics.height,
        };
        if (!rectOverlapsAny(bounds, obstacles)) return bounds;
        candidates.push({ bounds, collisionArea: totalCollisionArea(bounds, obstacles) });
      }
    }
  }
  // The fixed midpoint/thirds grid can miss a real gap between nearby labels.
  // Only exhausted searches use obstacle-derived intervals; already clear
  // placements and route geometry remain unchanged.
  for (const segment of segments) {
    const bounds = placeInFreeInterval(segment, metrics, obstacles);
    if (bounds) return bounds;
  }
  // A native drag can shorten a gap below the label width. Try the nearest
  // obstacle boundary beside the route instead of stopping at fixed offsets.
  for (const segment of segments) {
    const bounds = placeBesideShortSegment(segment, metrics, obstacles);
    if (bounds) return bounds;
  }
  return candidates.sort((left, right) => left.collisionArea - right.collisionArea)[0]?.bounds;
}

function placeBesideShortSegment(segment: Segment, size: { width: number; height: number },
  obstacles: RoutingRect[]): RoutingRect | undefined {
  const horizontal = segment.start.y === segment.end.y;
  if (!horizontal && segment.start.x !== segment.end.x) return undefined;
  const x = (segment.start.x + segment.end.x) / 2, y = (segment.start.y + segment.end.y) / 2;
  const across = horizontal ? y : x, half = (horizontal ? size.height : size.width) / 2;
  const positions = obstacles.flatMap(rect => {
    const near = horizontal ? rect.y : rect.x, length = horizontal ? rect.height : rect.width;
    return [near - half - 2, near + length + half + 2];
  }).filter(value => Math.abs(value - across) <= 96)
    .sort((a, b) => Math.abs(a - across) - Math.abs(b - across) || a - b);
  for (const position of positions) {
    const bounds = { x: (horizontal ? x : position) - size.width / 2,
      y: (horizontal ? position : y) - size.height / 2, width: size.width, height: size.height };
    if (!rectOverlapsAny(bounds, obstacles)) return bounds;
  }
  return undefined;
}

function placeInFreeInterval(
  segment: Segment, size: { width: number; height: number }, obstacles: RoutingRect[],
): RoutingRect | undefined {
  const horizontal = segment.start.y === segment.end.y;
  if (!horizontal && segment.start.x !== segment.end.x) return undefined;
  const start = horizontal ? segment.start.x : segment.start.y;
  const end = horizontal ? segment.end.x : segment.end.y;
  const halfLength = (horizontal ? size.width : size.height) / 2;
  const halfWidth = (horizontal ? size.height : size.width) / 2;
  const min = Math.min(start, end) + halfLength;
  const max = Math.max(start, end) - halfLength;
  if (min >= max) return undefined;
  const midpoint = (start + end) / 2;
  for (const offset of OFFSETS) {
    const across = (horizontal ? segment.start.y : segment.start.x) + offset;
    const blocked = obstacles.filter(rect => {
      const near = horizontal ? rect.y : rect.x;
      const far = near + (horizontal ? rect.height : rect.width);
      return across - halfWidth < far + 2 && across + halfWidth > near - 2;
    }).map(rect => {
      const near = horizontal ? rect.x : rect.y;
      return { min: near - halfLength - 2,
        max: near + (horizontal ? rect.width : rect.height) + halfLength + 2 };
    }).sort((a, b) => a.min - b.min);
    const anchors = freeAnchors(min, max, midpoint, blocked);
    for (const anchor of anchors) {
      const bounds = { x: (horizontal ? anchor : across) - size.width / 2,
        y: (horizontal ? across : anchor) - size.height / 2, width: size.width, height: size.height };
      if (!rectOverlapsAny(bounds, obstacles)) return bounds;
    }
  }
  return undefined;
}

function freeAnchors(min: number, max: number, midpoint: number,
  blocked: { min: number; max: number }[]): number[] {
  let cursor = min;
  const anchors: number[] = [];
  for (const interval of blocked) {
    if (interval.max < cursor) continue;
    if (interval.min > max) break;
    if (interval.min > cursor) anchors.push(Math.max(cursor, Math.min(midpoint, interval.min)));
    cursor = Math.max(cursor, interval.max);
    if (cursor >= max) break;
  }
  if (cursor < max) anchors.push(Math.max(cursor, Math.min(midpoint, max)));
  return anchors.sort((a, b) => Math.abs(a - midpoint) - Math.abs(b - midpoint) || a - b);
}

function rectOverlapsAny(rect: RoutingRect, obstacles: RoutingRect[]): boolean {
  const topLeft = { x: rect.x, y: rect.y };
  const topRight = { x: rect.x + rect.width, y: rect.y };
  const bottomRight = { x: rect.x + rect.width, y: rect.y + rect.height };
  const bottomLeft = { x: rect.x, y: rect.y + rect.height };
  return pathHitsObstacles([topLeft, topRight, bottomRight, bottomLeft, topLeft], obstacles) ||
    obstacles.some((obstacle) => rect.x < obstacle.x + obstacle.width && rect.x + rect.width > obstacle.x &&
      rect.y < obstacle.y + obstacle.height && rect.y + rect.height > obstacle.y);
}

function totalCollisionArea(rect: RoutingRect, obstacles: RoutingRect[]): number {
  return obstacles.reduce((sum, obstacle) => {
    const width = Math.max(0, Math.min(rect.x + rect.width, obstacle.x + obstacle.width) - Math.max(rect.x, obstacle.x));
    const height = Math.max(0, Math.min(rect.y + rect.height, obstacle.y + obstacle.height) - Math.max(rect.y, obstacle.y));
    return sum + width * height;
  }, 0);
}
