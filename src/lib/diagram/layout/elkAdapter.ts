import type { ElkExtendedEdge, ElkNode, ElkPoint, ElkPort } from "elkjs/lib/elk-api";
import type { LayoutContainer, LayoutEdge, LayoutGraph, LayoutNode, LayoutPoint } from "./types";
import { pairedReturnIds } from "./pairedReturns";

const ELK_VERSION = "0.12.0";

export async function runElkLayout(graph: LayoutGraph): Promise<LayoutGraph> {
  const startedAt = performance.now();
  const elk = await createInlineElk();
  try {
    const output = await elk.layout(toElkGraph(graph));
    return fromElkGraph(graph, output, performance.now() - startedAt);
  } finally {
    try {
      elk.terminateWorker();
    } catch {
      // elkjs 的 Node bundled 适配器暴露该方法，但其内联 worker 没有 terminate。
    }
  }
}

async function createInlineElk() {
  // ELK's UMD bundle mistakes our host Worker for its own ELK message endpoint
  // when document is absent, replacing self.onmessage and omitting its inline
  // Worker export. Select its unchanged inline adapter during module init only.
  // Next.js replaces bare typeof window in client bundles, including workers.
  const scope = globalThis as unknown as Record<string, unknown>;
  const workerHost = typeof scope.postMessage === "function" && !scope.window && !scope.document;
  if (!workerHost) {
    const { default: ELK } = await import("elkjs/lib/elk.bundled.js");
    return new ELK();
  }
  const hadDocument = Object.hasOwn(scope, "document");
  const originalDocument = scope.document;
  scope.document = {};
  try {
    const { default: ELK } = await import("elkjs/lib/elk.bundled.js");
    return new ELK();
  }
  finally {
    if (hadDocument) scope.document = originalDocument;
    else delete scope.document;
  }
}

export function toElkGraph(graph: LayoutGraph): ElkNode {
  const returns = pairedReturnIds(graph.edges);
  const placementGraph = returns.size ? { ...graph, edges: graph.edges.filter(edge => !returns.has(edge.id)) } : graph;
  const elementNodes = new Map<string, ElkNode>();
  for (const container of sorted(graph.containers)) elementNodes.set(container.id, containerToElk(container, graph));
  for (const node of sorted(graph.nodes)) elementNodes.set(node.id, nodeToElk(node, placementGraph));

  const rootChildren: ElkNode[] = [];
  for (const element of [...sorted(graph.containers), ...sorted(graph.nodes)]) {
    const elkNode = elementNodes.get(element.id)!;
    const parent = element.parentId ? elementNodes.get(element.parentId) : undefined;
    if (parent) (parent.children ||= []).push(elkNode);
    else rootChildren.push(elkNode);
  }
  const orderById = new Map([...graph.containers, ...graph.nodes].map((element) => [element.id, element.order]));
  sortElkChildren(rootChildren, orderById);

  return {
    id: graph.id,
    children: rootChildren,
    // All source edges remain in fromElkGraph and the final router. Only
    // explicit responses are absent from ELK's placement constraints.
    edges: sorted(placementGraph.edges).map(edgeToElk),
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": directionToElk(graph.direction),
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": String(Math.min(graph.horizontalGap, graph.verticalGap)),
      "elk.layered.spacing.nodeNodeBetweenLayers": String(
        graph.direction === "LR" || graph.direction === "RL" ? graph.horizontalGap : graph.verticalGap,
      ),
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.layered.crossingMinimization.forceNodeModelOrder": "true",
      "elk.hierarchyHandling": "INCLUDE_CHILDREN",
      "elk.randomSeed": String(graph.metadata.seed),
    },
  };
}

function fromElkGraph(graph: LayoutGraph, output: ElkNode, durationMs: number): LayoutGraph {
  const nodes = new Map(graph.nodes.map((node) => [node.id, { ...node }]));
  const containers = new Map(graph.containers.map((container) => [container.id, { ...container }]));
  applyAbsolutePositions(output.children || [], 0, 0, nodes, containers);
  const positionedNodes = graph.nodes.map((original) => {
    const positioned = nodes.get(original.id)!;
    return original.positionLocked ? { ...positioned, x: original.x, y: original.y } : positioned;
  });
  const positionedContainers = graph.containers.map((original) => {
    const positioned = containers.get(original.id)!;
    return original.positionLocked ? { ...positioned, x: original.x, y: original.y } : positioned;
  });
  const elementBounds = new Map([...positionedNodes, ...positionedContainers].map((item) => [item.id, item]));
  const outputEdges = new Map((output.edges || []).map((edge) => [edge.id, edge]));
  const edges = graph.edges.map((edge) => edge.routeLocked && edge.points.length
    ? edge
    : { ...edge, points: edgePoints(outputEdges.get(edge.id), edge, elementBounds) });
  const positionedElements = [...positionedNodes, ...positionedContainers];
  const width = Math.max(Number(output.width || 0), ...positionedElements.map((node) => node.x + node.width), 0);
  const height = Math.max(Number(output.height || 0), ...positionedElements.map((node) => node.y + node.height), 0);

  return {
    ...graph,
    width,
    height,
    nodes: positionedNodes,
    containers: positionedContainers,
    edges,
    metadata: { ...graph.metadata, engine: "elk", engineVersion: ELK_VERSION, durationMs },
  };
}

function nodeToElk(node: LayoutNode, graph: LayoutGraph): ElkNode {
  const ports = node.ports.map((port) => ({
    id: elkPortId(node.id, port.id),
    width: 8,
    height: 8,
    layoutOptions: port.side === "auto" ? undefined : { "elk.port.side": sideToElk(port.side) },
  } satisfies ElkPort));
  return {
    id: node.id,
    width: node.width,
    height: node.height,
    ports,
    layoutOptions: nodeLayoutOptions(node, graph, ports.some((port) => port.layoutOptions)),
  };
}

function containerToElk(container: LayoutContainer, graph: LayoutGraph): ElkNode {
  const padding = graph.containerPadding;
  return {
    id: container.id,
    width: container.width,
    height: container.height,
    children: [],
    layoutOptions: {
      "elk.padding": `[top=${padding + container.titleHeight},left=${padding},bottom=${padding},right=${padding}]`,
      "elk.algorithm": "layered",
      "elk.direction": directionToElk(graph.direction),
      "elk.edgeRouting": "ORTHOGONAL",
    },
  };
}

function edgeToElk(edge: LayoutEdge): ElkExtendedEdge {
  return {
    id: edge.id,
    sources: [edge.sourcePortId ? elkPortId(edge.sourceId, edge.sourcePortId) : edge.sourceId],
    targets: [edge.targetPortId ? elkPortId(edge.targetId, edge.targetPortId) : edge.targetId],
    layoutOptions: { "elk.layered.priority.direction": String(edge.routingPriority) },
  };
}

function nodeLayoutOptions(node: LayoutNode, graph: LayoutGraph, fixedPorts: boolean): Record<string, string> | undefined {
  const options: Record<string, string> = {};
  if (fixedPorts) options["elk.portConstraints"] = "FIXED_SIDE";
  const ranked = graph.nodes.filter((item) => item.rank !== undefined);
  if (node.rank !== undefined && ranked.length > 1) {
    const ranks = ranked.map((item) => item.rank!);
    const firstRank = Math.min(...ranks);
    const lastRank = Math.max(...ranks);
    const hasIncoming = graph.edges.some((edge) => layoutTargetId(edge) === node.id);
    const hasOutgoing = graph.edges.some((edge) => layoutSourceId(edge) === node.id);
    if (firstRank < lastRank && node.rank === firstRank && !hasIncoming) {
      options["elk.layered.layering.layerConstraint"] = "FIRST";
    }
    if (firstRank < lastRank && node.rank === lastRank && !hasOutgoing) {
      options["elk.layered.layering.layerConstraint"] = "LAST";
    }
  }
  return Object.keys(options).length ? options : undefined;
}

function layoutSourceId(edge: LayoutEdge): string {
  const value = edge.data?.layoutSourceElementId;
  return typeof value === "string" ? value : edge.sourceId;
}

function layoutTargetId(edge: LayoutEdge): string {
  const value = edge.data?.layoutTargetElementId;
  return typeof value === "string" ? value : edge.targetId;
}

function applyAbsolutePositions(
  children: ElkNode[],
  offsetX: number,
  offsetY: number,
  nodes: Map<string, LayoutNode>,
  containers: Map<string, LayoutContainer>,
) {
  for (const child of children) {
    const x = offsetX + Number(child.x || 0);
    const y = offsetY + Number(child.y || 0);
    const node = nodes.get(child.id);
    const container = containers.get(child.id);
    if (node) Object.assign(node, { x, y, width: Number(child.width || node.width), height: Number(child.height || node.height) });
    if (container) Object.assign(container, {
      x,
      y,
      width: Math.max(container.width, Number(child.width || 0)),
      height: Math.max(container.height, Number(child.height || 0)),
    });
    if (child.children) applyAbsolutePositions(child.children, x, y, nodes, containers);
  }
}

function edgePoints(
  edge: ElkExtendedEdge | undefined,
  source: LayoutEdge,
  elements: Map<string, { x: number; y: number; width: number; height: number }>,
): LayoutPoint[] {
  const sections = edge?.sections || [];
  const points = sections.flatMap((section, index) => [
    ...(index === 0 ? [section.startPoint] : []),
    ...(section.bendPoints || []),
    section.endPoint,
  ]).map(copyPoint);
  if (points.length >= 2) return removeDuplicatePoints(points);
  const start = elements.get(source.sourceId);
  const end = elements.get(source.targetId);
  if (!start || !end) return [];
  return [center(start), center(end)];
}

function copyPoint(point: ElkPoint): LayoutPoint {
  return { x: Number(point.x), y: Number(point.y) };
}

function center(rect: { x: number; y: number; width: number; height: number }): LayoutPoint {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function removeDuplicatePoints(points: LayoutPoint[]): LayoutPoint[] {
  return points.filter((point, index) => index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y);
}

function elkPortId(nodeId: string, portId: string): string {
  return `${nodeId}::${portId}`;
}

function directionToElk(direction: LayoutGraph["direction"]): string {
  return ({ TD: "DOWN", LR: "RIGHT", BT: "UP", RL: "LEFT" } as const)[direction];
}

function sideToElk(side: Exclude<LayoutNode["ports"][number]["side"], "auto">): string {
  return ({ top: "NORTH", right: "EAST", bottom: "SOUTH", left: "WEST" } as const)[side];
}

function sorted<T extends { id: string; order?: number }>(items: T[]): T[] {
  return [...items].sort((left, right) =>
    (left.order ?? Number.MAX_SAFE_INTEGER) - (right.order ?? Number.MAX_SAFE_INTEGER)
      || left.id.localeCompare(right.id));
}

function sortElkChildren(children: ElkNode[], orderById: Map<string, number>) {
  children.sort((left, right) =>
    (orderById.get(left.id) ?? Number.MAX_SAFE_INTEGER) - (orderById.get(right.id) ?? Number.MAX_SAFE_INTEGER)
      || left.id.localeCompare(right.id));
  for (const child of children) if (child.children) sortElkChildren(child.children, orderById);
}
