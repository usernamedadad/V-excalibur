import { chooseEdgeEndpoints } from "../routing/ports";
import { simplifyOrthogonalPath } from "../routing/geometry";
import type { LayoutGraph, LayoutNode } from "./types";

interface TreeNode { id: string; order: number }
interface TreeEdge { sourceId: string; targetId: string; directed: boolean }
interface RootedTree {
  root: string;
  children: Map<string, string[]>;
  depth: Map<string, number>;
  order: string[];
}

/** Topology only: never infer or repair missing semantic parent relations. */
export function describeRootedTree(nodes: TreeNode[], edges: TreeEdge[]): RootedTree | undefined {
  if (!nodes.length || edges.length !== nodes.length - 1) return undefined;
  const byId = new Map(nodes.map(node => [node.id, node]));
  if (byId.size !== nodes.length) return undefined;
  const children = new Map(nodes.map(node => [node.id, [] as string[]]));
  const parents = new Set<string>();
  for (const edge of edges) {
    if (!edge.directed || !byId.has(edge.sourceId) || !byId.has(edge.targetId)
      || edge.sourceId === edge.targetId || parents.has(edge.targetId)) return undefined;
    parents.add(edge.targetId);
    children.get(edge.sourceId)!.push(edge.targetId);
  }
  const roots = nodes.filter(node => !parents.has(node.id));
  if (roots.length !== 1) return undefined;
  for (const siblings of children.values()) siblings.sort((a, b) =>
    byId.get(a)!.order - byId.get(b)!.order || a.localeCompare(b));
  const root = roots[0].id;
  const depth = new Map([[root, 0]]);
  const order = [root];
  for (let index = 0; index < order.length; index += 1) {
    for (const child of children.get(order[index])!) {
      if (depth.has(child)) return undefined;
      depth.set(child, depth.get(order[index])! + 1);
      order.push(child);
    }
  }
  return order.length === nodes.length ? { root, children, depth, order } : undefined;
}

export function canLayoutTree(graph: LayoutGraph): boolean {
  // Preserve native containers, user locks and explicit port constraints in the
  // existing general pipeline rather than trying to override them for appearance.
  return !graph.containers.length
    && !graph.nodes.some(node => node.parentId || node.positionLocked)
    && !graph.edges.some(edge => edge.kind !== "hierarchy" || edge.routeLocked || edge.sourcePortId || edge.targetPortId)
    && Boolean(describeRootedTree(graph.nodes, graph.edges));
}

/** Variable-size subtrees, aligned depth bands and centered parents; no model calls. */
export function layoutTree(graph: LayoutGraph): LayoutGraph {
  const tree = describeRootedTree(graph.nodes, graph.edges);
  if (!canLayoutTree(graph) || !tree) throw new Error("Tree layout requires an unlocked rooted tree");
  const started = performance.now();
  const horizontal = graph.direction === "LR" || graph.direction === "RL";
  const crossSize = (node: LayoutNode) => horizontal ? node.height : node.width;
  const flowSize = (node: LayoutNode) => horizontal ? node.width : node.height;
  const siblingGap = horizontal ? graph.verticalGap : graph.horizontalGap;
  const levelGap = horizontal ? graph.horizontalGap : graph.verticalGap;
  const byId = new Map(graph.nodes.map(node => [node.id, node]));
  const spans = new Map<string, number>();
  const levelSizes: number[] = [];
  for (const id of [...tree.order].reverse()) {
    const node = byId.get(id)!;
    const children = tree.children.get(id)!;
    const childSpan = children.reduce((sum, child) => sum + spans.get(child)!, 0)
      + Math.max(0, children.length - 1) * siblingGap;
    spans.set(id, Math.max(crossSize(node), childSpan));
    const depth = tree.depth.get(id)!;
    levelSizes[depth] = Math.max(levelSizes[depth] ?? 0, flowSize(node));
  }
  const levelStarts = [0];
  for (let depth = 1; depth < levelSizes.length; depth += 1) {
    levelStarts.push(levelStarts[depth - 1] + levelSizes[depth - 1] + levelGap);
  }
  const starts = new Map([[tree.root, 0]]);
  const positions = new Map<string, { x: number; y: number }>();
  for (const id of tree.order) {
    const node = byId.get(id)!;
    const start = starts.get(id)!;
    const span = spans.get(id)!;
    const cross = start + (span - crossSize(node)) / 2;
    const flow = levelStarts[tree.depth.get(id)!];
    positions.set(id, horizontal ? { x: flow, y: cross } : { x: cross, y: flow });
    const children = tree.children.get(id)!;
    const total = children.reduce((sum, child) => sum + spans.get(child)!, 0)
      + Math.max(0, children.length - 1) * siblingGap;
    let cursor = start + (span - total) / 2;
    for (const child of children) {
      starts.set(child, cursor);
      cursor += spans.get(child)! + siblingGap;
    }
  }
  const margin = graph.containerPadding;
  const crossExtent = spans.get(tree.root)!;
  const flowExtent = levelStarts.at(-1)! + levelSizes.at(-1)!;
  const reverse = graph.direction === "BT" || graph.direction === "RL";
  const nodes = graph.nodes.map(node => {
    const position = positions.get(node.id)!;
    const flow = horizontal ? position.x : position.y;
    // Reverse entire depth bands, not individual boxes: mixed-size siblings
    // retain the same alignment coordinate in all four directions.
    const primary = reverse ? flowExtent - flow - levelSizes[tree.depth.get(node.id)!] : flow;
    return { ...node, rank: tree.depth.get(node.id),
      x: margin + (horizontal ? primary : position.x),
      y: margin + (horizontal ? position.y : primary) };
  });
  const positioned = new Map(nodes.map(node => [node.id, node]));
  const sides = treePortSides(graph.direction);
  const edges = graph.edges.map(edge => {
    const source = positioned.get(edge.sourceId)!;
    const target = positioned.get(edge.targetId)!;
    const { start, end } = chooseEdgeEndpoints(source, target, graph.direction, 0, sides.source, sides.target);
    // Route in the gap between whole depth bands, outside even the widest
    // sibling. Per-edge midpoints can cut through long labels' nodes in RL/BT.
    const depth = tree.depth.get(edge.sourceId)!;
    const bandChannel = levelStarts[depth] + levelSizes[depth] + levelGap / 2;
    const channel = margin + (reverse ? flowExtent - bandChannel : bandChannel);
    const points = horizontal
      ? [start, { x: channel, y: start.y }, { x: channel, y: end.y }, end]
      : [start, { x: start.x, y: channel }, { x: end.x, y: channel }, end];
    return { ...edge, points: simplifyOrthogonalPath(points) };
  });
  return { ...graph, nodes, edges,
    width: (horizontal ? flowExtent : crossExtent) + margin * 2,
    height: (horizontal ? crossExtent : flowExtent) + margin * 2,
    metadata: { ...graph.metadata, engine: "specialized", engineVersion: "tidy-tree-1",
      durationMs: performance.now() - started } };
}

export function treePortSides(direction: LayoutGraph["direction"]) {
  const sides = {
    TD: { source: "bottom", target: "top" }, BT: { source: "top", target: "bottom" },
    LR: { source: "right", target: "left" }, RL: { source: "left", target: "right" },
  } as const;
  return sides[direction];
}
