import type { QualityReport } from "../quality/types";
import type { LayoutGraph, LayoutNode } from "./types";

export type LayoutOrderVariant = "semantic" | "barycentric" | "reverse-branches";

export interface LayoutSearchPolicy {
  candidateLimit: number;
  minimumNodeCount: number;
  maximumNodeCount: number;
  sweepRounds: number;
  orderVariants: LayoutOrderVariant[];
}

export const DEFAULT_LAYOUT_SEARCH_POLICY: LayoutSearchPolicy = {
  candidateLimit: 4,
  minimumNodeCount: 8,
  maximumNodeCount: 120,
  sweepRounds: 2,
  orderVariants: ["semantic", "barycentric", "reverse-branches"],
};

export function buildLayoutCandidates(
  graph: LayoutGraph,
  overrides: Partial<LayoutSearchPolicy> = {},
): LayoutGraph[] {
  const policy = resolvePolicy(overrides);
  if (graph.nodes.length < policy.minimumNodeCount
    || graph.nodes.length > policy.maximumNodeCount
    || graph.nodes.some((node) => node.positionLocked)) {
    return [graph];
  }
  const candidates: LayoutGraph[] = [];
  const signatures = new Set<string>();
  for (const variant of policy.orderVariants) {
    const candidate = applyVariant(graph, variant, policy.sweepRounds);
    const signature = orderSignature(candidate);
    if (signatures.has(signature)) continue;
    signatures.add(signature);
    candidates.push(candidate);
    if (candidates.length >= policy.candidateLimit) break;
  }
  return candidates.length ? candidates : [graph];
}

export function scoreLayoutQuality(report: QualityReport, graph?: LayoutGraph): number {
  const metrics = report.metrics;
  const hardErrors = metrics.nodeOverlapCount
    + metrics.edgeThroughNodeCount
    + metrics.invalidEndpointCount
    + metrics.textOverflowCount
    + metrics.containerOverflowCount;
  const ratio = graph && graph.width > 0 && graph.height > 0
    ? Math.max(graph.width / graph.height, graph.height / graph.width) : 1;
  const proportionPenalty = graph?.metadata.moduleLayout ? Math.max(0, ratio - 2.2) * 2000 : 0;
  const regionPenalty = graph ? regionOrganizationPenalty(graph) : 0;
  return hardErrors * 100_000 + proportionPenalty + regionPenalty
    + metrics.groupingViolationCount * 500
    + metrics.edgeCrossingCount * 120
    + metrics.labelCollisionCount * 80
    + metrics.alignmentDeviationCount * 24
    + metrics.spacingDeviationCount * 16
    + metrics.readingOrderViolationCount * 12
    + metrics.bendCount * 4
    - Math.min(metrics.spaceUtilization, 1) * 10;
}

function regionOrganizationPenalty(graph: LayoutGraph): number {
  const intent = graph.metadata.moduleLayout;
  if (!intent || intent.arrangement === "flow") return 0;
  const byId = new Map(graph.containers.filter(container => !container.parentId).map(container => [container.id, container]));
  const regions = intent.regions.map(region => byId.get(region.sourceId)).filter(region => region !== undefined);
  let violations = 0;
  for (let index = 1; index < regions.length; index++) {
    const previous = regions[index - 1], current = regions[index];
    const ordered = intent.arrangement === "rows" ? current.y >= previous.y + previous.height
      : current.x >= previous.x + previous.width;
    if (!ordered) violations++;
  }
  return violations * 2000;
}

function resolvePolicy(overrides: Partial<LayoutSearchPolicy>): LayoutSearchPolicy {
  return {
    candidateLimit: positiveInteger(overrides.candidateLimit, DEFAULT_LAYOUT_SEARCH_POLICY.candidateLimit),
    minimumNodeCount: nonNegativeInteger(overrides.minimumNodeCount, DEFAULT_LAYOUT_SEARCH_POLICY.minimumNodeCount),
    maximumNodeCount: positiveInteger(overrides.maximumNodeCount, DEFAULT_LAYOUT_SEARCH_POLICY.maximumNodeCount),
    sweepRounds: positiveInteger(overrides.sweepRounds, DEFAULT_LAYOUT_SEARCH_POLICY.sweepRounds),
    orderVariants: overrides.orderVariants?.length
      ? [...new Set(overrides.orderVariants)]
      : DEFAULT_LAYOUT_SEARCH_POLICY.orderVariants,
  };
}

function applyVariant(graph: LayoutGraph, variant: LayoutOrderVariant, rounds: number): LayoutGraph {
  if (variant === "semantic") return graph;
  if (variant === "reverse-branches") return { ...graph, nodes: reverseBranches(graph.nodes) };
  let nodes = graph.nodes.map((node) => ({ ...node }));
  for (let round = 0; round < rounds; round += 1) nodes = barycentricSweep(graph, nodes);
  return { ...graph, nodes };
}

function barycentricSweep(graph: LayoutGraph, nodes: LayoutNode[]): LayoutNode[] {
  const orderById = new Map(nodes.map((node) => [node.id, node.order]));
  const neighbors = new Map(nodes.map((node) => [node.id, [] as string[]]));
  for (const edge of graph.edges) {
    neighbors.get(edge.sourceId)?.push(edge.targetId);
    neighbors.get(edge.targetId)?.push(edge.sourceId);
  }
  return reorderGroups(nodes, (group) => [...group].sort((left, right) =>
    barycenter(left.id, neighbors, orderById) - barycenter(right.id, neighbors, orderById)
      || left.order - right.order
      || left.id.localeCompare(right.id)));
}

function reverseBranches(nodes: LayoutNode[]): LayoutNode[] {
  return reorderGroups(nodes, (group) => {
    const fixed = group.filter((node) => node.backboneIndex !== undefined);
    if (fixed.length === group.length) return group;
    const branches = group.filter((node) => node.backboneIndex === undefined).reverse();
    let branchIndex = 0;
    return group.map((node) => node.backboneIndex === undefined ? branches[branchIndex++] : node);
  });
}

function reorderGroups(
  nodes: LayoutNode[],
  arrange: (nodes: LayoutNode[]) => LayoutNode[],
): LayoutNode[] {
  const groups = new Map<string, LayoutNode[]>();
  for (const node of nodes) {
    const key = `${node.parentId ?? "root"}:${node.rank ?? "unranked"}`;
    groups.set(key, [...(groups.get(key) ?? []), node]);
  }
  const updated = new Map<string, LayoutNode>();
  for (const group of groups.values()) {
    const orderSlots = group.map((node) => node.order).sort((left, right) => left - right);
    const arranged = arrange([...group].sort((left, right) => left.order - right.order || left.id.localeCompare(right.id)));
    arranged.forEach((node, index) => updated.set(node.id, { ...node, order: orderSlots[index] }));
  }
  return nodes.map((node) => updated.get(node.id) ?? node);
}

function barycenter(
  id: string,
  neighbors: Map<string, string[]>,
  orderById: Map<string, number>,
): number {
  const orders = (neighbors.get(id) ?? [])
    .map((neighborId) => orderById.get(neighborId))
    .filter((order): order is number => order !== undefined);
  if (!orders.length) return orderById.get(id) ?? Number.MAX_SAFE_INTEGER;
  return orders.reduce((sum, order) => sum + order, 0) / orders.length;
}

function orderSignature(graph: LayoutGraph): string {
  return [...graph.nodes]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((node) => `${node.id}:${node.order}`)
    .join("|");
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return Number.isInteger(value) && value! > 0 ? value! : fallback;
}

function nonNegativeInteger(value: number | undefined, fallback: number): number {
  return Number.isInteger(value) && value! >= 0 ? value! : fallback;
}
