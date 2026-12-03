import type { LayoutContainer, LayoutGraph } from "../layout/types";
import { expandRect, type RoutingRect } from "./geometry";

export function buildRoutingObstacles(
  graph: LayoutGraph,
  excludedIds: Set<string>,
  clearance: number,
  titleLanePadding = 0,
): RoutingRect[] {
  const nodeObstacles = graph.nodes
    .filter((node) => !excludedIds.has(node.id))
    .map((node) => expandRect(node, clearance));
  const titleObstacles = graph.containers
    .filter((container) => !excludedIds.has(container.id))
    .map(container => containerTitleRect(container, Boolean(graph.metadata.moduleLayout)))
    .map((rect) => {
      const expanded = expandRect(rect, clearance);
      return { ...expanded, x: expanded.x - titleLanePadding, width: expanded.width + titleLanePadding * 2 };
    });
  return [...nodeObstacles, ...titleObstacles];
}

export function buildModuleObstacles(
  graph: LayoutGraph,
  excludedIds: Set<string>,
  clearance: number,
): RoutingRect[] {
  return graph.containers
    .filter((container) => !excludedIds.has(container.id))
    .map((container) => expandRect(container, clearance));
}

function containerTitleRect(container: LayoutContainer, measuredHeading: boolean): RoutingRect {
  // A free-form region's empty heading space is not a solid routing wall.
  // Protect the measured native title and description, including their padding.
  const width = measuredHeading ? container.headingWidth ?? container.width : container.width;
  return { x: container.x, y: container.y, width: Math.min(width, container.width), height: container.titleHeight };
}
