import type { LayoutGraph } from "../layout/types";
import type { RoutingRect } from "./geometry";
import { pointOnSide, type EdgeEndpoints, type PortSide } from "./ports";

type Endpoint = RoutingRect & { id: string };

/** Split the existing total search allowance, rather than increasing it. */
export function partitionSearchLimit(used: number, limit: number, slots: number, roundUp = false): number {
  const share = Math.max(0, limit - used) / Math.max(1, slots);
  return used + (roundUp ? Math.ceil(share) : Math.floor(share));
}

export function timeLaneAnchors(graph: LayoutGraph, endpoints: EdgeEndpoints,
  source: Endpoint, target: Endpoint): EdgeEndpoints {
  if (graph.metadata.engineVersion !== "time-lanes-1") return endpoints;
  const milestone = (id: string) => graph.nodes.some(node => node.id === id && node.kind === "milestone");
  // Rectangular side offsets do not lie on a diamond's actual perimeter.
  return { ...endpoints,
    start: milestone(source.id) ? pointOnSide(source, endpoints.sourceSide) : endpoints.start,
    end: milestone(target.id) ? pointOnSide(target, endpoints.targetSide) : endpoints.end };
}

export function timeLaneSideVariants(graph: LayoutGraph, endpoints: EdgeEndpoints): [PortSide, PortSide][] | undefined {
  if (graph.metadata.engineVersion !== "time-lanes-1") return undefined;
  return [["top", "top"], ["bottom", "bottom"],
    [endpoints.sourceSide, "bottom"], ["bottom", endpoints.targetSide],
    [endpoints.sourceSide, "top"], ["top", endpoints.targetSide], ["left", "left"], ["right", "right"]]
    .filter(([source, target], index, pairs) => pairs.findIndex(pair => pair[0] === source && pair[1] === target) === index
      && (source !== endpoints.sourceSide || target !== endpoints.targetSide)) as [PortSide, PortSide][];
}
