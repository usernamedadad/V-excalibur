import type { LayoutEdge, LayoutGraph } from "../layout/types";
import type { PortSide } from "./ports";

/** Connect facing region interfaces rather than far-apart node centers.
 * Explicit user ports take precedence at the caller. Nested layouts keep their
 * existing routing, since sibling regions alone define this interface. */
export function moduleInterfaceSides(graph: LayoutGraph, edge: LayoutEdge):
  { source: PortSide; target: PortSide } | undefined {
  if (!graph.metadata.moduleLayout || edge.data?.channelIntent !== "cross-module") return undefined;
  const sourceParent = graph.nodes.find(node => node.id === edge.sourceId)?.parentId;
  const targetParent = graph.nodes.find(node => node.id === edge.targetId)?.parentId;
  const source = graph.containers.find(container => container.id === sourceParent);
  const target = graph.containers.find(container => container.id === targetParent);
  if (!source || !target || source.id === target.id || source.parentId !== target.parentId) return undefined;
  if (source.y + source.height <= target.y) return { source: "bottom", target: "top" };
  if (target.y + target.height <= source.y) return { source: "top", target: "bottom" };
  if (source.x + source.width <= target.x) return { source: "right", target: "left" };
  if (target.x + target.width <= source.x) return { source: "left", target: "right" };
  return undefined;
}
