import type { ModuleLayoutIntent } from "../composition/moduleLayout";
import type { LayoutGraph, LayoutNode } from "./types";

type RegionHint = ModuleLayoutIntent["regions"][number];
interface Layer { start: number; end: number; nodes: LayoutNode[] }

/** Fold whole ELK layers, preserving branches instead of turning all nodes into a list. */
export function wrapModuleFlow(graph: LayoutGraph, hint: RegionHint | undefined): LayoutGraph {
  if (!hint || !["LR", "RL"].includes(graph.direction)) return graph;
  const layers = horizontalLayers(graph.nodes, graph.direction === "RL");
  const widest = Math.max(...layers.map(layer => layer.end - layer.start), 1);
  const columns = Math.max(2, Math.min(hint.wrapAfter ?? 6, Math.floor((1600 + graph.horizontalGap) / (widest + graph.horizontalGap))));
  if (layers.length <= columns) return graph;
  const columnWidth = widest + graph.horizontalGap;
  const positions = new Map<string, LayoutNode>();
  let rowY = 0;
  for (let start = 0; start < layers.length; start += columns) {
    const band = layers.slice(start, start + columns);
    const reverse = (Math.floor(start / columns) % 2 === 1) !== (graph.direction === "RL");
    const minY = Math.min(...band.flatMap(layer => layer.nodes.map(node => node.y)));
    const rowHeight = Math.max(...band.flatMap(layer => layer.nodes.map(node => node.y + node.height))) - minY;
    band.forEach((layer, index) => {
      const column = reverse ? columns - 1 - index : index;
      for (const node of layer.nodes) positions.set(node.id, { ...node,
        x: column * columnWidth + node.x - layer.start, y: rowY + node.y - minY });
    });
    rowY += rowHeight + graph.verticalGap;
  }
  const nodes = graph.nodes.map(node => positions.get(node.id) ?? node);
  return { ...graph, nodes,
    width: Math.max(...nodes.map(node => node.x + node.width), 0),
    height: Math.max(...nodes.map(node => node.y + node.height), 0) };
}

function horizontalLayers(nodes: LayoutNode[], reverse: boolean): Layer[] {
  const layers: Layer[] = [];
  for (const node of [...nodes].sort((left, right) => left.x - right.x)) {
    const last = layers[layers.length - 1];
    if (last && node.x < last.end - 1) {
      last.end = Math.max(last.end, node.x + node.width);
      last.nodes.push(node);
    } else layers.push({ start: node.x, end: node.x + node.width, nodes: [node] });
  }
  return reverse ? layers.reverse() : layers;
}

/** Keep a verified main path readable; auxiliary links still remain in the routed graph. */
export function arrangeBackboneModules(graph: LayoutGraph): LayoutGraph | undefined {
  if (graph.metadata.layoutStrategy !== "architecture" || graph.metadata.moduleLayout?.arrangement !== "flow") return;
  const byId = new Map(graph.nodes.map(node => [node.id, node]));
  const main = graph.primaryBackbone.map(id => byId.get(id));
  if (main.length < 3 || main.some(node => !node) || new Set(graph.primaryBackbone).size !== main.length) return;
  const spine = main as LayoutNode[];
  if (spine.slice(1).some((node, index) => !graph.edges.some(edge => edge.directed
    && edge.sourceId === spine[index].id && edge.targetId === node.id && edge.data?.compositionRole === "primary"))) return;
  const mainIds = new Set(graph.primaryBackbone);
  const branches = graph.nodes.filter(node => !mainIds.has(node.id));
  if (!branches.length) return;
  const horizontal = ["LR", "RL"].includes(graph.direction);
  const along = (node: LayoutNode) => horizontal ? node.width : node.height;
  const across = (node: LayoutNode) => horizontal ? node.height : node.width;
  const alongGap = horizontal ? graph.horizontalGap : graph.verticalGap;
  const acrossGap = horizontal ? graph.verticalGap : graph.horizontalGap;
  const mainBreadth = Math.max(...spine.map(across));
  const positions = new Map<string, { along: number; across: number }>();
  let cursor = 0;
  const ordered = ["RL", "BT"].includes(graph.direction) ? [...spine].reverse() : spine;
  for (const node of ordered) {
    positions.set(node.id, { along: cursor, across: (mainBreadth - across(node)) / 2 });
    cursor += along(node) + alongGap;
  }
  const attached = branches.map(node => {
    const weights = new Map<string, number>();
    for (const edge of graph.edges) {
      const neighbor = edge.sourceId === node.id ? edge.targetId : edge.targetId === node.id ? edge.sourceId : undefined;
      if (neighbor && mainIds.has(neighbor)) weights.set(neighbor, (weights.get(neighbor) ?? 0) + edge.routingPriority);
    }
    const anchor = [...weights].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!anchor) return;
    const target = byId.get(anchor)!;
    return { node, start: Math.max(0, positions.get(anchor)!.along + (along(target) - along(node)) / 2) };
  });
  if (attached.some(item => !item)) return;
  let branchEnd = -alongGap;
  for (const { node, start } of (attached as { node: LayoutNode; start: number }[]).sort((a, b) => a.start - b.start || a.node.order - b.node.order)) {
    const position = Math.max(start, branchEnd + alongGap);
    positions.set(node.id, { along: position, across: mainBreadth + acrossGap });
    branchEnd = position + along(node);
  }
  const nodes = graph.nodes.map(node => {
    const position = positions.get(node.id)!;
    return { ...node, x: horizontal ? position.along : position.across, y: horizontal ? position.across : position.along };
  });
  return { ...graph, nodes, width: Math.max(...nodes.map(node => node.x + node.width)),
    height: Math.max(...nodes.map(node => node.y + node.height)) };
}

export function arrangeModuleUnits(graph: LayoutGraph): LayoutGraph | undefined {
  const hint = graph.metadata.moduleLayout;
  if (!hint || hint.arrangement === "flow") return;
  const order = new Map(hint.regions.map((region, index) => [region.sourceId, index]));
  const nodes = [...graph.nodes].sort((left, right) =>
    (order.get(left.id) ?? hint.regions.length + left.order) - (order.get(right.id) ?? hint.regions.length + right.order));
  let cursor = 0;
  const rows = hint.arrangement === "rows";
  const breadth = Math.max(...nodes.map(node => rows ? node.width : node.height), 0);
  const gap = rows ? graph.verticalGap : graph.horizontalGap;
  const positioned = nodes.map(node => {
    const result = { ...node, x: rows ? (breadth - node.width) / 2 : cursor,
      y: rows ? cursor : (breadth - node.height) / 2 };
    cursor += (rows ? node.height : node.width) + gap;
    return result;
  });
  return { ...graph, nodes: positioned,
    width: Math.max(...positioned.map(node => node.x + node.width), 0),
    height: Math.max(...positioned.map(node => node.y + node.height), 0) };
}
