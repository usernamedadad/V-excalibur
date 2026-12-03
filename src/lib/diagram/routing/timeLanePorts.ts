import type { LayoutGraph } from "../layout/types";
import type { PortSide } from "./ports";

export function timeLanePortSides(graph: LayoutGraph,
  source: TimeEndpoint,
  target: TimeEndpoint,
): { source: PortSide; target: PortSide } | undefined {
  if (graph.metadata.engineVersion !== "time-lanes-1") return undefined;
  const dx = target.x + target.width / 2 - source.x - source.width / 2;
  const dy = target.y + target.height / 2 - source.y - source.height / 2;
  const readingEdgeAligned = graph.direction === "RL"
    ? Math.abs(source.x + source.width - target.x - target.width) < 1
    : Math.abs(source.x - target.x) < 1;
  const bypass = (Math.abs(dx) < 1 || readingEdgeAligned) && source.parentId && source.parentId === target.parentId
    ? bypassSide(graph, source, target) : undefined;
  if (bypass) return { source: bypass, target: bypass };
  if (Math.abs(dx) < 1 || source.parentId && source.parentId === target.parentId && Math.abs(source.y - target.y) > 1
    || Boolean(source.parentId) !== Boolean(target.parentId)) return dy >= 0
    ? { source: "bottom", target: "top" } : { source: "top", target: "bottom" };
  return dx >= 0 ? { source: "right", target: "left" } : { source: "left", target: "right" };
}

interface TimeEndpoint {
  id?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  parentId?: string;
}

/** Local skips use the flank with less external traffic at intervening tasks.
 * A fixed flank would cut through dependencies entering/leaving those tasks.
 * Names, task kinds and phase labels play no role in this decision.
 */
function bypassSide(graph: LayoutGraph, source: TimeEndpoint, target: TimeEndpoint): PortSide | undefined {
  const sourceY = source.y + source.height / 2;
  const targetY = target.y + target.height / 2;
  const between = graph.nodes.filter(node => node.parentId === source.parentId
    && node.id !== source.id && node.id !== target.id
    && node.y + node.height / 2 > Math.min(sourceY, targetY)
    && node.y + node.height / 2 < Math.max(sourceY, targetY));
  if (!between.length) return undefined;
  const connectable = new Map([...graph.nodes, ...graph.containers].map(node => [node.id, node]));
  let left = 0;
  let right = 0;
  for (const node of between) {
    const x = node.x + node.width / 2;
    for (const edge of graph.edges) {
      const otherId = edge.sourceId === node.id ? edge.targetId : edge.targetId === node.id ? edge.sourceId : undefined;
      const other = otherId ? connectable.get(otherId) : undefined;
      if (!other || other.parentId === node.parentId) continue;
      const delta = other.x + other.width / 2 - x;
      if (delta < -1) left += 1;
      if (delta > 1) right += 1;
    }
  }
  return left <= right ? "left" : "right";
}
