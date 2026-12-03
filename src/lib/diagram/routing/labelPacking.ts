import type { LayoutEdge } from "../layout/types";
import type { RoutingRect } from "./geometry";
import { placeEdgeLabel } from "./labels";

/** Final routes can free space that was occupied during greedy placement.
 * Revisit only colliding, generated labels once, without moving any path. */
export function packCollidingEdgeLabels(edges: LayoutEdge[], geometry: RoutingRect[]): LayoutEdge[] {
  const byId = new Map(edges.map(edge => [edge.id, edge]));
  const ordered = [...edges].sort((a, b) => b.routingPriority - a.routingPriority || a.id.localeCompare(b.id));
  for (const original of ordered) {
    const edge = byId.get(original.id)!;
    if (edge.routeLocked || !edge.labelBounds) continue;
    const obstacles = [...geometry, ...[...byId.values()].flatMap(other =>
      other.id !== edge.id && other.labelBounds ? [other.labelBounds] : [])];
    if (!collides(edge.labelBounds, obstacles)) continue;
    const bounds = placeEdgeLabel(edge.label, edge.points, obstacles, edge.labelMeasurement);
    if (!bounds) continue;
    // Never trade a label collision for a node collision or merely move the
    // overlap elsewhere. An unresolved result remains available as evidence.
    if (collides(bounds, obstacles)) continue;
    byId.set(edge.id, { ...edge, labelBounds: bounds });
  }
  return edges.map(edge => byId.get(edge.id)!);
}

function collides(rect: RoutingRect, obstacles: RoutingRect[]): boolean {
  return obstacles.some(other => rect.x < other.x + other.width && rect.x + rect.width > other.x
    && rect.y < other.y + other.height && rect.y + rect.height > other.y);
}
