import type { LayoutGraph, LayoutNode } from "./types";

interface Cluster { nodes: LayoutNode[]; width: number; height: number; anchor?: LayoutNode }
type Side = "above" | "below" | "left" | "right";

/** Execute relative design hints before routing; never derive new semantic links. */
export function arrangeRelativeModules(graph: LayoutGraph): LayoutGraph | undefined {
  const hints = graph.metadata.moduleLayout;
  const available = new Set(graph.nodes.map(node => node.id));
  const placements = hints?.regions.filter(region => region.placement && available.has(region.sourceId)
    && available.has(region.placement.relativeTo)) ?? [];
  if (!placements.length || graph.nodes.some(node => node.positionLocked)) return;
  const byId = new Map(graph.nodes.map(node => [node.id, node]));
  const children = new Map<string, { id: string; side: Side }[]>();
  for (const region of placements) {
    const { relativeTo, side } = region.placement!;
    children.set(relativeTo, [...(children.get(relativeTo) ?? []), { id: region.sourceId, side }]);
  }
  const dependent = new Set(placements.map(region => region.sourceId));
  const order = new Map(hints!.regions.map((region, index) => [region.sourceId, index]));
  const roots = graph.nodes.filter(node => !dependent.has(node.id))
    .sort((a, b) => (order.get(a.id) ?? hints!.regions.length + a.order) - (order.get(b.id) ?? hints!.regions.length + b.order));
  if (!roots.length) return;
  const build = (id: string, path: Set<string>): Cluster => {
    if (path.has(id)) throw new Error(`区域定位存在循环: ${id}`);
    const node = { ...byId.get(id)!, x: 0, y: 0 };
    const nodes = [node];
    const branch = children.get(id) ?? [];
    for (const side of ["left", "right", "above", "below"] as const) {
      const clusters = branch.filter(child => child.side === side).map(child => build(child.id, new Set([...path, id])));
      if (!clusters.length) continue;
      const vertical = side === "left" || side === "right";
      const band = pack(clusters, vertical, graph.horizontalGap, graph.verticalGap);
      const top = Math.min(...nodes.map(item => item.y));
      const bottom = Math.max(...nodes.map(item => item.y + item.height));
      const x = side === "left" ? -graph.horizontalGap - band.width : side === "right" ? node.width + graph.horizontalGap : (node.width - band.width) / 2;
      const y = side === "above" ? top - graph.verticalGap - band.height : side === "below" ? bottom + graph.verticalGap : (node.height - band.height) / 2;
      nodes.push(...band.nodes.map(child => ({ ...child, x: child.x + x, y: child.y + y })));
    }
    const cluster = normalize(nodes);
    return { ...cluster, anchor: cluster.nodes.find(item => item.id === id) };
  };
  const vertical = hints!.arrangement === "rows" || (hints!.arrangement === "flow" && ["TD", "BT"].includes(graph.direction));
  const result = pack(roots.map(node => build(node.id, new Set())), vertical, graph.horizontalGap, graph.verticalGap, "anchor");
  const positions = new Map(result.nodes.map(node => [node.id, node]));
  return { ...graph, width: result.width, height: result.height, nodes: graph.nodes.map(node => positions.get(node.id) ?? node) };
}

function pack(clusters: Cluster[], vertical: boolean, horizontalGap: number, verticalGap: number, centered: boolean | "anchor" = true): Cluster {
  const nodes: LayoutNode[] = [];
  const breadth = Math.max(...clusters.map(cluster => vertical ? cluster.width : cluster.height), 0);
  let cursor = 0;
  for (const cluster of clusters) {
    const anchor = cluster.anchor;
    const offset = centered === "anchor" && anchor
      ? -(vertical ? anchor.x + anchor.width / 2 : anchor.y + anchor.height / 2)
      : centered ? (breadth - (vertical ? cluster.width : cluster.height)) / 2 : 0;
    nodes.push(...cluster.nodes.map(node => ({ ...node, x: node.x + (vertical ? offset : cursor), y: node.y + (vertical ? cursor : offset) })));
    cursor += (vertical ? cluster.height + verticalGap : cluster.width + horizontalGap);
  }
  return normalize(nodes);
}

function normalize(nodes: LayoutNode[]): Cluster {
  const minX = Math.min(...nodes.map(node => node.x), 0), minY = Math.min(...nodes.map(node => node.y), 0);
  const positioned = nodes.map(node => ({ ...node, x: node.x - minX, y: node.y - minY }));
  return { nodes: positioned, width: Math.max(...positioned.map(node => node.x + node.width), 0),
    height: Math.max(...positioned.map(node => node.y + node.height), 0) };
}
