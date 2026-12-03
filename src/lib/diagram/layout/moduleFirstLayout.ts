import { runElkLayout } from "./elkAdapter";
import { layoutNestedModules } from "./recursiveModuleLayout";
import type { LayoutContainer, LayoutEdge, LayoutGraph, LayoutNode } from "./types";
import { arrangeBackboneModules, arrangeModuleUnits, wrapModuleFlow } from "./moduleFlow";
import { arrangeRelativeModules } from "./relativeModules";
import { arrangeRegionContents } from "./regionContents";

export function canUseModuleFirstLayout(graph: LayoutGraph): boolean {
  if (!graph.containers.length || (graph.containers.length < 2 &&
    !graph.metadata.moduleLayout?.regions.some(region => region.layout || region.placement))) return false;
  if (graph.metadata.layoutStrategy === "bpmn" || graph.metadata.layoutStrategy === "swimlane") return false;
  if (graph.containers.some((container) => /^(?:pool|lane)$/i.test(container.kind))) return false;
  if (graph.nodes.some((node) => node.positionLocked)) return false;
  if (graph.containers.some((container) => container.positionLocked)) return false;
  const containerIds = new Set(graph.containers.map((container) => container.id));
  if (graph.containers.some((container) => container.parentId && !containerIds.has(container.parentId))) return false;
  return graph.nodes.every((node) => !node.parentId || graph.containers.some((container) => container.id === node.parentId));
}

export async function layoutModulesFirst(graph: LayoutGraph): Promise<LayoutGraph> {
  if (!canUseModuleFirstLayout(graph)) return runElkLayout(graph);
  if (graph.containers.some((container) => container.parentId)) return layoutNestedModules(graph);
  const startedAt = performance.now();
  const localNodes = new Map<string, LayoutNode>();
  const sizedContainers: LayoutContainer[] = [];
  for (const container of graph.containers) {
    const result = await layoutContainerContents(graph, container);
    sizedContainers.push(result.container);
    for (const node of result.nodes) localNodes.set(node.id, node);
  }

  const moduleGraph = buildModuleGraph(graph, sizedContainers);
  const modules = arrangeRelativeModules(moduleGraph) ?? arrangeModuleUnits(moduleGraph) ?? arrangeBackboneModules(moduleGraph) ?? await runElkLayout(moduleGraph);
  const positionedModules = new Map(modules.nodes.map((node) => [node.id, node]));
  const containers = sizedContainers.map((container) => {
    const positioned = positionedModules.get(container.id)!;
    return { ...container, x: positioned.x, y: positioned.y };
  });
  const containerById = new Map(containers.map((container) => [container.id, container]));
  const nodes = graph.nodes.map((node) => positionFinalNode(node, localNodes, positionedModules, containerById));
  const bounds = [...nodes, ...containers];

  return {
    ...graph,
    width: Math.max(...bounds.map((item) => item.x + item.width), 0),
    height: Math.max(...bounds.map((item) => item.y + item.height), 0),
    nodes,
    containers,
    metadata: {
      ...graph.metadata,
      engine: "elk",
      engineVersion: graph.metadata.moduleLayout ? "module-regions-v1" : "module-first-v1",
      durationMs: performance.now() - startedAt,
    },
  };
}

async function layoutContainerContents(
  graph: LayoutGraph,
  container: LayoutContainer,
): Promise<{ container: LayoutContainer; nodes: LayoutNode[] }> {
  const members = graph.nodes.filter((node) => node.parentId === container.id);
  if (!members.length) return { container, nodes: [] };
  const memberIds = new Set(members.map((node) => node.id));
  const hint = graph.metadata.moduleLayout?.regions.find(region => region.sourceId === container.id);
  const balanced = hint && !graph.edges.some(edge => memberIds.has(edge.sourceId) && memberIds.has(edge.targetId));
  const cards = members.filter(node => node.presentation !== "item");
  const cardWidth = Math.max(...cards.map(node => node.width), 0), cardHeight = Math.max(...cards.map(node => node.height), 0);
  const localGraph: LayoutGraph = {
    ...graph,
    direction: hint?.direction ?? graph.direction,
    id: `${graph.id}:${container.id}`,
    width: 0,
    height: 0,
    nodes: members.map((node) => ({ ...node, parentId: undefined, x: 0, y: 0,
      ...(balanced && node.presentation !== "item" && !node.sizeLocked ? { width: cardWidth, height: cardHeight } : {}) })),
    containers: [],
    edges: graph.edges.filter((edge) => memberIds.has(edge.sourceId) && memberIds.has(edge.targetId)),
    primaryBackbone: graph.primaryBackbone.filter((id) => memberIds.has(id)),
  };
  const designed = arrangeRegionContents(localGraph, hint);
  const peers = hint && hint.layout !== "flow" && !localGraph.edges.length ? arrangeModuleUnits({ ...localGraph, metadata: { ...localGraph.metadata,
    moduleLayout: { arrangement: hint.direction === "LR" || hint.direction === "RL" ? "columns" : "rows", regions: [] } } }) : undefined;
  const unwrapped = designed ?? peers ?? await runElkLayout(localGraph);
  const peerHint = peers && hint && hint.wrapAfter === undefined
    ? { ...hint, wrapAfter: Math.max(2, Math.ceil(Math.sqrt(members.length))) } : hint;
  const laidOut = designed ?? wrapModuleFlow(unwrapped, peerHint);
  const minX = Math.min(...laidOut.nodes.map((node) => node.x), 0);
  const minY = Math.min(...laidOut.nodes.map((node) => node.y), 0);
  const nodes = laidOut.nodes.map((node) => ({
    ...node,
    parentId: container.id,
    x: node.x - minX + graph.containerPadding,
    y: node.y - minY + graph.containerPadding + container.titleHeight,
  }));
  const width = Math.max(container.width, ...nodes.map((node) => node.x + node.width + graph.containerPadding));
  const height = Math.max(container.height, ...nodes.map((node) => node.y + node.height + graph.containerPadding));
  return { container: { ...container, width, height,
    ...(hint ? { readingDirection: hint.direction, foldedFlow: laidOut !== unwrapped } : {}) }, nodes };
}

function buildModuleGraph(graph: LayoutGraph, containers: LayoutContainer[]): LayoutGraph {
  const containerIds = new Set(containers.map((container) => container.id));
  const parentByNode = new Map(graph.nodes.map((node) => [node.id, node.parentId]));
  const rootNodes = graph.nodes.filter((node) => !node.parentId).map((node) => ({ ...node, x: 0, y: 0 }));
  const proxies = containers.map(containerProxy);
  const edges = graph.edges
    .map((edge) => moduleEdge(edge, parentByNode, containerIds))
    .filter((edge): edge is LayoutEdge => Boolean(edge));
  return {
    ...graph,
    id: `${graph.id}:modules`,
    width: 0,
    height: 0,
    nodes: [...proxies, ...rootNodes],
    containers: [],
    edges,
    primaryBackbone: unique(graph.primaryBackbone.map((id) => parentByNode.get(id) || id)),
  };
}

function containerProxy(container: LayoutContainer): LayoutNode {
  return {
    id: container.id,
    kind: container.kind,
    label: container.label,
    x: 0,
    y: 0,
    width: container.width,
    height: container.height,
    sections: [],
    ports: [],
    positionLocked: false,
    order: container.order,
  };
}

function moduleEdge(
  edge: LayoutEdge,
  parentByNode: Map<string, string | undefined>,
  containerIds: Set<string>,
): LayoutEdge | undefined {
  const sourceId = parentByNode.get(edge.sourceId) || edge.sourceId;
  const targetId = parentByNode.get(edge.targetId) || edge.targetId;
  if (sourceId === targetId) return undefined;
  if (!parentByNode.has(sourceId) && !containerIds.has(sourceId)) return undefined;
  if (!parentByNode.has(targetId) && !containerIds.has(targetId)) return undefined;
  return {
    ...edge,
    sourceId,
    targetId,
    sourcePortId: undefined,
    targetPortId: undefined,
    points: [],
    labelBounds: undefined,
    routeLocked: false,
  };
}

function positionFinalNode(
  original: LayoutNode,
  localNodes: Map<string, LayoutNode>,
  positionedModules: Map<string, LayoutNode>,
  containers: Map<string, LayoutContainer>,
): LayoutNode {
  if (!original.parentId) return positionedModules.get(original.id) ?? original;
  const local = localNodes.get(original.id);
  const container = containers.get(original.parentId);
  if (!local || !container) return original;
  return { ...local, x: container.x + local.x, y: container.y + local.y };
}

function unique(ids: string[]): string[] {
  return ids.filter((id, index) => ids.indexOf(id) === index);
}
