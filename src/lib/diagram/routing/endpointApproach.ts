import type { LayoutGraph, LayoutPoint } from "../layout/types";
import { pairedReturnIds } from "../layout/pairedReturns";
import { expandRect, simplifyOrthogonalPath, type RoutingRect } from "./geometry";
import { pointOnSide, type EdgeEndpoints, type PortSide } from "./ports";

export interface EndpointApproach {
  source: RoutingRect;
  target: RoutingRect;
  sourceSide: PortSide;
  targetSide: PortSide;
  clearance: number;
}

export function pairedArchitectureRelations(graph: LayoutGraph): Set<string> {
  if (graph.metadata.layoutStrategy !== "architecture" && !graph.metadata.moduleLayout) return new Set();
  const nodes = new Set(graph.nodes.map(node => node.id));
  const returns = pairedReturnIds(graph.edges);
  const paired = graph.edges.filter(edge => returns.has(edge.id) && edge.sourceId !== edge.targetId
    && nodes.has(edge.sourceId) && nodes.has(edge.targetId));
  return new Set(paired.flatMap(edge => [edge.id, edge.data!.responseTo as string]));
}

/** Same-face U channels need mirrored port order, otherwise their two ends cross. */
export function orientPairedEndpoints(endpoints: EdgeEndpoints, target: RoutingRect, offset: number): EdgeEndpoints {
  return endpoints.sourceSide === endpoints.targetSide
    ? { ...endpoints, end: pointOnSide(target, endpoints.targetSide, -offset) } : endpoints;
}

/** A bound arrow must leave and enter normal to its chosen connection face. */
export function followsEndpointApproach(points: LayoutPoint[], approach: EndpointApproach): boolean {
  if (points.length < 2) return false;
  return pointsOutward(points[0], points[1], approach.sourceSide)
    && pointsOutward(points[points.length - 1], points[points.length - 2], approach.targetSide);
}

function pointsOutward(port: LayoutPoint, neighbor: LayoutPoint, side: PortSide): boolean {
  if (side === "left") return neighbor.y === port.y && neighbor.x < port.x;
  if (side === "right") return neighbor.y === port.y && neighbor.x > port.x;
  if (side === "top") return neighbor.x === port.x && neighbor.y < port.y;
  return neighbor.x === port.x && neighbor.y > port.y;
}

export function approachAnchors(start: LayoutPoint, end: LayoutPoint, approach: EndpointApproach,
  obstacles: RoutingRect[]) {
  const sourceDistance = escapeDistance(start, approach.sourceSide, approach.clearance, obstacles);
  const targetDistance = escapeDistance(end, approach.targetSide, approach.clearance, obstacles);
  const outward = (port: LayoutPoint, side: PortSide, distance: number) => ({
    x: port.x + (side === "left" ? -distance : side === "right" ? distance : 0),
    y: port.y + (side === "top" ? -distance : side === "bottom" ? distance : 0),
  });
  return {
    start: outward(start, approach.sourceSide, sourceDistance), end: outward(end, approach.targetSide, targetDistance),
    obstacles: [expandRect(approach.source, sourceDistance), expandRect(approach.target, targetDistance)],
  };
}

function escapeDistance(port: LayoutPoint, side: PortSide, clearance: number, obstacles: RoutingRect[]): number {
  let distance = Math.max(1, clearance);
  for (const rect of obstacles) {
    const horizontal = side === "left" || side === "right";
    const coordinate = horizontal ? port.y : port.x;
    const low = horizontal ? rect.y : rect.x;
    const high = low + (horizontal ? rect.height : rect.width);
    if (coordinate <= low || coordinate >= high) continue;
    const gap = side === "right" ? rect.x - port.x : side === "left" ? port.x - rect.x - rect.width
      : side === "bottom" ? rect.y - port.y : port.y - rect.y - rect.height;
    if (gap >= 0) distance = Math.min(distance, gap);
  }
  return distance;
}

export function attachApproach(start: LayoutPoint, end: LayoutPoint, middle: LayoutPoint[]): LayoutPoint[] {
  return simplifyOrthogonalPath([start, ...middle, end]);
}

export function endpointApproach(source: RoutingRect, target: RoutingRect, endpoints: EdgeEndpoints,
  clearance: number): EndpointApproach {
  return { source, target, sourceSide: endpoints.sourceSide, targetSide: endpoints.targetSide, clearance };
}

/** Containment and overlapping shapes need internal routing, not outward escape. */
export function separatedEndpointApproach(source: RoutingRect, target: RoutingRect, endpoints: EdgeEndpoints,
  clearance: number): EndpointApproach | undefined {
  const gap = Math.max(target.x - source.x - source.width, source.x - target.x - target.width,
    target.y - source.y - source.height, source.y - target.y - target.height);
  if (gap <= 0) return undefined;
  return endpointApproach(source, target, endpoints, Math.min(clearance, gap / 2));
}
