import type { LayoutGraph } from "../layout/types";
import { routeLayoutGraph } from "../routing/orthogonalRouter";
import type { RoutingOptions } from "../routing/types";
import { evaluateDiagramQuality } from "./evaluate";
import {
  expandContainersToContents,
  expandTextOverflowNodes,
  separateOverlappingNodes,
  textBoundsForNode,
} from "./repairRules";
import type { QualityReport, QualityScene } from "./types";
import type { RepairMeasurer } from "../layout/compileProfile";
import type { RoutingCallProfile } from "../routing/profile";

const MAX_REPAIR_PASSES = 3;

export interface LayoutRepairResult {
  graph: LayoutGraph;
  report: QualityReport;
  passes: number;
}

export function repairLayoutGraph(input: LayoutGraph, routingOptions: RoutingOptions = {},
  measure: RepairMeasurer = (_stage, run) => run(),
  routingSink?: (rows: RoutingCallProfile[]) => void,
): LayoutRepairResult {
  let graph = input;
  let report = measure("quality", () => evaluateLayoutGraph(graph));
  for (let pass = 1; pass <= MAX_REPAIR_PASSES; pass += 1) {
    if (report.passed) return { graph, report, passes: pass - 1 };
    graph = measure("repair", () => {
      let repaired = expandTextOverflowNodes(graph);
      repaired = expandContainersToContents(repaired);
      repaired = separateOverlappingNodes(repaired);
      return expandContainersToContents(repaired);
    });
    graph = measure("routing", () => routeLayoutGraph(graph, routingOptions, routingSink));
    report = measure("quality", () => evaluateLayoutGraph(graph));
    if (report.passed || pass === MAX_REPAIR_PASSES) return { graph, report, passes: pass };
  }
  return { graph, report, passes: MAX_REPAIR_PASSES };
}

export function evaluateLayoutGraph(graph: LayoutGraph): QualityReport {
  return evaluateDiagramQuality(toQualityScene(graph));
}

export function toQualityScene(graph: LayoutGraph): QualityScene {
  return {
    readingLayouts: Object.fromEntries(graph.containers.filter(container => container.readingDirection)
      .map(container => [container.id, { direction: container.readingDirection!, folded: Boolean(container.foldedFlow) }])),
    nodes: graph.nodes.map((node) => ({
      id: node.id,
      bounds: { x: node.x, y: node.y, width: node.width, height: node.height },
      textBounds: textBoundsForNode(node),
      containerId: node.parentId,
      rank: node.rank,
      order: node.order,
      laneId: node.laneId,
      backboneIndex: node.backboneIndex,
    })),
    containers: graph.containers.map((container) => ({
      id: container.id,
      bounds: { x: container.x, y: container.y, width: container.width, height: container.height },
      containerId: container.parentId,
      order: container.order,
    })),
    edges: graph.edges.map((edge) => ({
      id: edge.id,
      sourceId: edge.sourceId,
      targetId: edge.targetId,
      points: edge.points,
      labelBounds: edge.labelBounds,
    })),
    direction: graph.direction,
    primaryBackbone: graph.primaryBackbone,
  };
}
