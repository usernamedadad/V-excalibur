import { chooseEdgeEndpoints } from "../routing/ports";
import { simplifyOrthogonalPath } from "../routing/geometry";
import { canLayoutTree, describeRootedTree, layoutTree } from "./treeLayout";
import type { LayoutGraph, LayoutNode } from "./types";

interface Branch { graph: LayoutGraph; side: "left" | "right" }

/** Explicit composition only. Native containers, ports and user locks remain authoritative. */
export function canLayoutHubSpoke(graph: LayoutGraph): boolean {
  if (graph.metadata.layoutStrategy !== "mindmap" || graph.metadata.composition?.family !== "hub-spoke"
    || !canLayoutTree(graph)) return false;
  const tree = describeRootedTree(graph.nodes, graph.edges)!;
  return (!graph.metadata.composition.anchorId || graph.metadata.composition.anchorId === tree.root)
    && tree.children.get(tree.root)!.length >= 2;
}

/** Compose existing variable-size trees around their semantic root; no new routing solver. */
export function layoutHubSpoke(graph: LayoutGraph): LayoutGraph {
  if (!canLayoutHubSpoke(graph)) throw new Error("Hub-spoke requires an unlocked mindmap with a valid central root");
  const started = performance.now();
  const tree = describeRootedTree(graph.nodes, graph.edges)!;
  const root = graph.nodes.find(node => node.id === tree.root)!;
  const gap = Math.max(graph.verticalGap, root.height);
  const heights = { left: 0, right: 0 };
  const branches: Branch[] = tree.children.get(tree.root)!.map(id => {
    const members = subtreeIds(id, tree.children);
    const side = heights.left <= heights.right ? "left" : "right";
    const local = layoutTree({ ...graph, direction: side === "left" ? "RL" : "LR", containerPadding: 0,
      nodes: graph.nodes.filter(node => members.has(node.id)),
      edges: graph.edges.filter(edge => members.has(edge.sourceId) && members.has(edge.targetId)),
    });
    heights[side] += local.height + gap;
    return { graph: local, side };
  });
  for (const side of ["left", "right"] as const) heights[side] -= gap;
  const widthOf = (side: Branch["side"]) => Math.max(0, ...branches.filter(branch => branch.side === side)
    .map(branch => branch.graph.width));
  const margin = graph.containerPadding;
  const corridor = Math.max(graph.horizontalGap, root.width / 2);
  const leftWidth = widthOf("left");
  const height = Math.max(root.height, heights.left, heights.right);
  const center = { ...root, x: margin + leftWidth + corridor, y: margin + (height - root.height) / 2 };
  const cursors = { left: margin + (height - heights.left) / 2, right: margin + (height - heights.right) / 2 };
  const positioned = new Map<string, LayoutNode>([[root.id, center]]);
  const paths = new Map<string, LayoutGraph["edges"][number]>();
  for (const branch of branches) {
    const x = branch.side === "left" ? margin + leftWidth - branch.graph.width : center.x + root.width + corridor;
    const y = cursors[branch.side];
    for (const node of branch.graph.nodes) positioned.set(node.id, { ...node, rank: tree.depth.get(node.id), x: node.x + x, y: node.y + y });
    for (const edge of branch.graph.edges) paths.set(edge.id, { ...edge,
      points: edge.points.map(point => ({ x: point.x + x, y: point.y + y })) });
    cursors[branch.side] += branch.graph.height + gap;
  }
  const edges = graph.edges.map(edge => {
    if (paths.has(edge.id)) return paths.get(edge.id)!;
    const target = positioned.get(edge.targetId)!;
    const right = target.x > center.x;
    const { start, end } = chooseEdgeEndpoints(center, target, right ? "LR" : "RL");
    const channel = (start.x + end.x) / 2;
    return { ...edge, points: simplifyOrthogonalPath([start, { x: channel, y: start.y }, { x: channel, y: end.y }, end]) };
  });
  return { ...graph, nodes: graph.nodes.map(node => positioned.get(node.id)!), edges,
    width: margin * 2 + leftWidth + corridor * 2 + root.width + widthOf("right"),
    height: height + margin * 2,
    metadata: { ...graph.metadata, engine: "specialized", engineVersion: "hub-spoke-1", durationMs: performance.now() - started },
  };
}

function subtreeIds(root: string, children: Map<string, string[]>): Set<string> {
  const ids = new Set([root]);
  for (const id of ids) for (const child of children.get(id)!) ids.add(child);
  return ids;
}

/** Reuse the tree endpoint contract per branch instead of imposing the old global TD direction. */
export function hubSpokePortSides(graph: LayoutGraph, source: { x: number }, target: { x: number }) {
  if (graph.metadata.engineVersion !== "hub-spoke-1") return undefined;
  return target.x > source.x ? { source: "right", target: "left" } as const
    : { source: "left", target: "right" } as const;
}
