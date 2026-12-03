import { runElkLayout } from "./elkAdapter";
import type { LayoutContainer, LayoutEdge, LayoutGraph, LayoutNode } from "./types";
import { arrangeRelativeModules } from "./relativeModules";
import { arrangeModuleUnits, wrapModuleFlow } from "./moduleFlow";
import { arrangeRegionContents } from "./regionContents";

interface ModuleTreeLayout {
  root: LayoutContainer;
  containers: LayoutContainer[];
  nodes: LayoutNode[];
}

export async function layoutNestedModules(graph: LayoutGraph): Promise<LayoutGraph> {
  const startedAt = performance.now();
  const topLevel = graph.containers.filter((container) => !container.parentId);
  const trees: ModuleTreeLayout[] = [];
  for (const container of topLevel) trees.push(await layoutContainerTree(graph, container));
  const rootNodes = graph.nodes.filter((node) => !node.parentId);
  const rootLayout = await layoutLevel(graph, `${graph.id}:root-modules`, rootNodes, trees);
  const nodesById = new Map(rootLayout.nodes.map((node) => [node.id, node]));
  const containersById = new Map(rootLayout.containers.map((container) => [container.id, container]));
  const nodes = graph.nodes.map((node) => nodesById.get(node.id) ?? node);
  const containers = graph.containers.map((container) => containersById.get(container.id) ?? container);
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
      engineVersion: "module-first-v2",
      durationMs: performance.now() - startedAt,
    },
  };
}

async function layoutContainerTree(
  graph: LayoutGraph,
  container: LayoutContainer,
): Promise<ModuleTreeLayout> {
  const childContainers = graph.containers.filter((item) => item.parentId === container.id);
  const children: ModuleTreeLayout[] = [];
  for (const child of childContainers) children.push(await layoutContainerTree(graph, child));
  const directNodes = graph.nodes.filter((node) => node.parentId === container.id);
  const level = await layoutLevel(graph, `${graph.id}:${container.id}`, directNodes, children);
  const offsetX = graph.containerPadding;
  const offsetY = graph.containerPadding + container.titleHeight;
  const nodes = level.nodes.map((node) => ({ ...node, x: node.x + offsetX, y: node.y + offsetY }));
  const containers = level.containers.map((item) => ({ ...item, x: item.x + offsetX, y: item.y + offsetY }));
  const contents = [...nodes, ...containers];
  const width = Math.max(container.width, ...contents.map((item) => item.x + item.width + graph.containerPadding));
  const height = Math.max(container.height, ...contents.map((item) => item.y + item.height + graph.containerPadding));
  const root = { ...container, x: 0, y: 0, width, height };
  return { root, containers: [root, ...containers], nodes };
}

async function layoutLevel(
  graph: LayoutGraph,
  id: string,
  directNodes: LayoutNode[],
  childTrees: ModuleTreeLayout[],
): Promise<{ containers: LayoutContainer[]; nodes: LayoutNode[] }> {
  const proxies = childTrees.map((tree) => containerProxy(tree.root));
  const units = [...proxies, ...directNodes.map((node) => ({ ...node, parentId: undefined, x: 0, y: 0 }))];
  if (!units.length) return { containers: [], nodes: [] };
  const unitByElement = buildUnitMap(directNodes, childTrees);
  const edges = graph.edges
    .map((edge) => edgeForLevel(edge, unitByElement))
    .filter((edge): edge is LayoutEdge => Boolean(edge));
  const levelGraph: LayoutGraph = {
    ...graph,
    id,
    width: 0,
    height: 0,
    nodes: units,
    containers: [],
    edges,
    primaryBackbone: unique(graph.primaryBackbone.map((elementId) => unitByElement.get(elementId)).filter(isString)),
  };
  const localId = directNodes[0]?.parentId ?? childTrees[0]?.root.parentId;
  const hint = graph.metadata.moduleLayout?.regions.find(region => region.sourceId === localId);
  if (hint) levelGraph.direction = hint.direction;
  const designed = arrangeRegionContents(levelGraph, hint);
  const peers = hint && hint.layout !== "flow" && !edges.length ? arrangeModuleUnits({ ...levelGraph, metadata: { ...levelGraph.metadata,
    moduleLayout: { arrangement: ["LR", "RL"].includes(hint.direction) ? "columns" : "rows", regions: [] } } }) : undefined;
  const positioned = arrangeRelativeModules(levelGraph) ?? designed ?? wrapModuleFlow(peers ?? await runElkLayout(levelGraph), hint);
  const positionById = new Map(positioned.nodes.map((node) => [node.id, node]));
  const directIds = new Set(directNodes.map((node) => node.id));
  const parents = new Map(directNodes.map((node) => [node.id, node.parentId]));
  const nodes: LayoutNode[] = positioned.nodes.filter((node) => directIds.has(node.id))
    .map((node) => ({ ...node, parentId: parents.get(node.id) }));
  const containers: LayoutContainer[] = [];
  for (const tree of childTrees) {
    const position = positionById.get(tree.root.id)!;
    containers.push(...tree.containers.map((container) => ({
      ...container,
      x: container.x + position.x,
      y: container.y + position.y,
    })));
    nodes.push(...tree.nodes.map((node) => ({ ...node, x: node.x + position.x, y: node.y + position.y })));
  }
  return { containers, nodes };
}

function buildUnitMap(
  directNodes: LayoutNode[],
  childTrees: ModuleTreeLayout[],
): Map<string, string> {
  const result = new Map(directNodes.map((node) => [node.id, node.id]));
  for (const tree of childTrees) {
    result.set(tree.root.id, tree.root.id);
    for (const container of tree.containers) result.set(container.id, tree.root.id);
    for (const node of tree.nodes) result.set(node.id, tree.root.id);
  }
  return result;
}

function edgeForLevel(edge: LayoutEdge, unitByElement: Map<string, string>): LayoutEdge | undefined {
  const sourceId = unitByElement.get(edge.sourceId);
  const targetId = unitByElement.get(edge.targetId);
  if (!sourceId || !targetId || sourceId === targetId) return undefined;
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

function unique(ids: string[]): string[] {
  return ids.filter((id, index) => ids.indexOf(id) === index);
}

function isString(value: string | undefined): value is string {
  return Boolean(value);
}
