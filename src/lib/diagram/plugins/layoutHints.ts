import type { DiagramSemanticModel, SemanticEdge } from "../ir/types";
import type { LayoutGraphInput } from "./types";
import { pairedReturnIds } from "../layout/pairedReturns";

interface DirectedLayoutOptions {
  lanes?: boolean;
  architecture?: boolean;
  reverseEdgeKinds?: RegExp;
  horizontalGap?: number;
  verticalGap?: number;
}

export function buildDirectedLayoutGraph(
  model: DiagramSemanticModel,
  options: DirectedLayoutOptions = {},
): LayoutGraphInput {
  const nodeIds = new Set(model.nodes.map((node) => node.id));
  const directedEdges = model.edges.filter((edge) => edge.directed && nodeIds.has(edge.sourceId) && nodeIds.has(edge.targetId));
  const layoutEdges = directedEdges.map((edge) => options.reverseEdgeKinds?.test(edge.kind)
    ? { ...edge, sourceId: edge.targetId, targetId: edge.sourceId }
    : edge);
  const layoutEdgeById = new Map(layoutEdges.map((edge) => [edge.id, edge]));
  const returns = pairedReturnIds(layoutEdges);
  const precedence = layoutEdges.filter(edge => !returns.has(edge.id));
  const ranks = calculateRanks(model, precedence);
  const backbone = findPrimaryBackbone(model, precedence, ranks);
  const backboneOrder = new Map(backbone.map((id, index) => [id, index]));
  const semanticOrder = new Map(model.nodes.map((node, index) => [node.id, index]));
  const containerOrder = new Map(model.containers.map((container, index) => [container.id, index]));

  const containers = model.containers.map((container, order) => ({
    id: container.id,
    parentId: container.parentId,
    order,
  }));
  const nodes = model.nodes.map((node) => ({
    id: node.id,
    parentId: node.parentId,
    rank: ranks.get(node.id),
    order: nodeOrder(node.id, semanticOrder, backboneOrder, ranks, options.architecture),
    laneId: options.lanes ? node.parentId : undefined,
    backboneIndex: backboneOrder.get(node.id),
  }));

  if (options.lanes) containers.sort((left, right) => (containerOrder.get(left.id) || 0) - (containerOrder.get(right.id) || 0));
  return {
    id: "root",
    children: [...containers, ...nodes],
    edges: model.edges.map((edge) => {
      const layoutEdge = layoutEdgeById.get(edge.id) || edge;
      return {
        id: edge.id,
        sourceId: layoutEdge.sourceId,
        targetId: layoutEdge.targetId,
        routingPriority: edgePriority(layoutEdge, backbone),
      };
    }),
    primaryBackbone: backbone,
    horizontalGap: options.horizontalGap,
    verticalGap: options.verticalGap,
  };
}

export function buildRelationshipLayoutGraph(model: DiagramSemanticModel): LayoutGraphInput {
  const degree = new Map(model.nodes.map((node) => [node.id, 0]));
  for (const edge of model.edges) {
    if (degree.has(edge.sourceId)) degree.set(edge.sourceId, degree.get(edge.sourceId)! + 1);
    if (degree.has(edge.targetId)) degree.set(edge.targetId, degree.get(edge.targetId)! + 1);
  }
  const ordered = [...model.nodes].sort((left, right) =>
    (degree.get(right.id) || 0) - (degree.get(left.id) || 0)
      || left.id.localeCompare(right.id));
  const order = new Map(ordered.map((node, index) => [node.id, index]));
  return {
    id: "root",
    children: [
      ...model.containers.map((container, index) => ({ id: container.id, parentId: container.parentId, order: index })),
      ...model.nodes.map((node) => ({
        id: node.id,
        parentId: node.parentId,
        order: model.containers.length + (order.get(node.id) || 0),
      })),
    ],
    edges: model.edges.map((edge) => ({
      id: edge.id,
      sourceId: edge.sourceId,
      targetId: edge.targetId,
      routingPriority: 100 + (degree.get(edge.sourceId) || 0) + (degree.get(edge.targetId) || 0),
    })),
    primaryBackbone: ordered.slice(0, Math.min(ordered.length, 3)).map((node) => node.id),
    horizontalGap: 120,
    verticalGap: 100,
  };
}

function calculateRanks(model: DiagramSemanticModel, edges: SemanticEdge[]): Map<string, number> {
  const ranks = new Map(model.nodes.map((node) => [node.id, 0]));
  const incoming = new Map(model.nodes.map((node) => [node.id, 0]));
  const outgoing = new Map(model.nodes.map((node) => [node.id, [] as string[]]));
  for (const edge of edges) {
    incoming.set(edge.targetId, (incoming.get(edge.targetId) || 0) + 1);
    outgoing.get(edge.sourceId)?.push(edge.targetId);
  }
  const queue = model.nodes.filter((node) => incoming.get(node.id) === 0).map((node) => node.id);
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const id = queue[cursor];
    for (const targetId of outgoing.get(id) || []) {
      ranks.set(targetId, Math.max(ranks.get(targetId) || 0, (ranks.get(id) || 0) + 1));
      incoming.set(targetId, (incoming.get(targetId) || 0) - 1);
      if (incoming.get(targetId) === 0) queue.push(targetId);
    }
  }
  return ranks;
}

function findPrimaryBackbone(
  model: DiagramSemanticModel,
  edges: SemanticEdge[],
  ranks: Map<string, number>,
): string[] {
  if (!model.nodes.length) return [];
  const incoming = new Set(edges.map((edge) => edge.targetId));
  const starts = model.nodes.filter((node) => !incoming.has(node.id));
  const orderedStarts = [...(starts.length ? starts : model.nodes)].sort((left, right) =>
    importanceScore(right.importance) - importanceScore(left.importance));
  const outgoing = new Map<string, SemanticEdge[]>();
  for (const edge of edges) outgoing.set(edge.sourceId, [...(outgoing.get(edge.sourceId) || []), edge]);
  const path: string[] = [];
  const visited = new Set<string>();
  let current = orderedStarts[0]?.id;
  while (current && !visited.has(current)) {
    path.push(current);
    visited.add(current);
    const candidates = (outgoing.get(current) || []).filter((edge) => !visited.has(edge.targetId));
    candidates.sort((left, right) => edgeScore(right, model, ranks) - edgeScore(left, model, ranks));
    current = candidates[0]?.targetId;
  }
  return path;
}

function edgeScore(edge: SemanticEdge, model: DiagramSemanticModel, ranks: Map<string, number>): number {
  const target = model.nodes.find((node) => node.id === edge.targetId);
  return importanceScore(edge.importance) * 100
    + importanceScore(target?.importance) * 10
    + (ranks.get(edge.targetId) || 0);
}

function edgePriority(edge: SemanticEdge, backbone: string[]): number {
  const sourceIndex = backbone.indexOf(edge.sourceId);
  if (sourceIndex >= 0 && backbone[sourceIndex + 1] === edge.targetId) return 200;
  return importanceScore(edge.importance) * 40 + 10;
}

function nodeOrder(
  id: string,
  semanticOrder: Map<string, number>,
  backboneOrder: Map<string, number>,
  ranks: Map<string, number>,
  architecture = false,
): number {
  const backboneIndex = backboneOrder.get(id);
  if (backboneIndex !== undefined) return backboneIndex * 100;
  const rank = ranks.get(id) || 0;
  return (architecture ? rank * 100 : 10_000) + (semanticOrder.get(id) || 0);
}

function importanceScore(importance: "primary" | "secondary" | "supporting" | undefined): number {
  return importance === "primary" ? 3 : importance === "supporting" ? 1 : 2;
}
