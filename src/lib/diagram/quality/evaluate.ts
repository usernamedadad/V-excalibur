import {
  containsRect,
  rectArea,
  rectsOverlap,
  sceneBounds,
  segmentIntersectsRectInterior,
  segmentsCross,
} from "./geometry";
import type {
  QualityDiagnostic,
  QualityEdge,
  QualityMetrics,
  QualityReport,
  QualityScene,
} from "./types";
import { evaluateStructuralQuality } from "./structure";

const EMPTY_METRICS: QualityMetrics = {
  nodeOverlapCount: 0,
  edgeThroughNodeCount: 0,
  invalidEndpointCount: 0,
  textOverflowCount: 0,
  containerOverflowCount: 0,
  edgeCrossingCount: 0,
  bendCount: 0,
  labelCollisionCount: 0,
  alignmentDeviationCount: 0,
  spacingDeviationCount: 0,
  groupingViolationCount: 0,
  readingOrderViolationCount: 0,
  spaceUtilization: 0,
};

function segments(edge: QualityEdge) {
  return edge.points.slice(0, -1).map((point, index) => [point, edge.points[index + 1]] as const);
}

export function evaluateDiagramQuality(scene: QualityScene): QualityReport {
  const metrics = { ...EMPTY_METRICS };
  const diagnostics: QualityDiagnostic[] = [];
  const nodesById = new Map(scene.nodes.map((node) => [node.id, node]));
  const containersById = new Map((scene.containers ?? []).map((node) => [node.id, node]));
  const connectableIds = new Set([...nodesById.keys(), ...containersById.keys()]);

  for (let index = 0; index < scene.nodes.length; index += 1) {
    const node = scene.nodes[index];
    for (const other of scene.nodes.slice(index + 1)) {
      if (!rectsOverlap(node.bounds, other.bounds)) continue;
      metrics.nodeOverlapCount += 1;
      diagnostics.push(error("node-overlap", [node.id, other.id], "节点发生重叠"));
    }
    if (node.textBounds && !containsRect(node.bounds, node.textBounds)) {
      metrics.textOverflowCount += 1;
      diagnostics.push(error("text-overflow", [node.id], "文字超出节点边界"));
    }
    if (node.containerId) {
      const container = containersById.get(node.containerId);
      if (!container || !containsRect(container.bounds, node.bounds)) {
        metrics.containerOverflowCount += 1;
        diagnostics.push(error("container-overflow", [node.id, node.containerId], "节点超出所属容器"));
      }
    }
  }

  for (const edge of scene.edges) {
    metrics.bendCount += Math.max(0, edge.points.length - 2);
    if (!connectableIds.has(edge.sourceId) || !connectableIds.has(edge.targetId) || edge.points.length < 2) {
      metrics.invalidEndpointCount += 1;
      diagnostics.push(error("invalid-endpoint", [edge.id], "连线端点无效"));
      continue;
    }
    for (const node of scene.nodes) {
      if (node.id === edge.sourceId || node.id === edge.targetId) continue;
      if (!segments(edge).some(([start, end]) => segmentIntersectsRectInterior(start, end, node.bounds))) continue;
      metrics.edgeThroughNodeCount += 1;
      diagnostics.push(error("edge-through-node", [edge.id, node.id], "连线穿过节点"));
    }
  }

  for (let edgeIndex = 0; edgeIndex < scene.edges.length; edgeIndex += 1) {
    const edge = scene.edges[edgeIndex];
    for (const other of scene.edges.slice(edgeIndex + 1)) {
      if (segments(edge).some(([a1, a2]) => segments(other).some(([b1, b2]) => segmentsCross(a1, a2, b1, b2)))) {
        metrics.edgeCrossingCount += 1;
        diagnostics.push(warning("edge-crossing", [edge.id, other.id], "连线发生交叉"));
      }
    }
  }

  const bounds = sceneBounds([
    ...scene.nodes.map((node) => node.bounds),
    ...(scene.containers ?? []).map((node) => node.bounds),
  ]);
  const occupied = scene.nodes.reduce((sum, node) => sum + rectArea(node.bounds), 0);
  metrics.spaceUtilization = bounds && rectArea(bounds) > 0 ? occupied / rectArea(bounds) : 0;
  const structural = evaluateStructuralQuality(scene);
  Object.assign(metrics, structural.metrics);
  diagnostics.push(...structural.diagnostics);

  return {
    passed: diagnostics.every((diagnostic) => diagnostic.severity !== "error"),
    metrics,
    diagnostics,
  };
}

function error(code: QualityDiagnostic["code"], elementIds: string[], message: string): QualityDiagnostic {
  return { code, elementIds, message, severity: "error" };
}

function warning(code: QualityDiagnostic["code"], elementIds: string[], message: string): QualityDiagnostic {
  return { code, elementIds, message, severity: "warning" };
}
