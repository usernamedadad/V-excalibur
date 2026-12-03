import type { ModuleLayoutIntent } from "../composition/moduleLayout";
import type { LayoutGraph } from "./types";

type RegionHint = ModuleLayoutIntent["regions"][number];

/** An explicit peer layout is independent of the presence of business edges. */
export function arrangeRegionContents(graph: LayoutGraph, hint?: RegionHint): LayoutGraph | undefined {
  if (!hint || !["grid", "list"].includes(hint.layout ?? "") || graph.nodes.some(node => node.positionLocked)) return;
  const members = [...graph.nodes].sort((a, b) => a.order - b.order);
  if (!members.length) return graph;
  const cards = members.filter(node => node.presentation !== "item");
  const cardWidth = Math.max(...cards.map(node => node.width), 0);
  const cardHeight = Math.max(...cards.map(node => node.height), 0);
  const units = members.map(node => node.presentation === "item" || node.sizeLocked ? node : { ...node, width: cardWidth, height: cardHeight });
  const width = Math.max(...units.map(node => node.width));
  const height = Math.max(...units.map(node => node.height));
  const horizontal = ["LR", "RL"].includes(hint.direction);
  const capacity = hint.layout === "list" ? units.length : hint.wrapAfter ?? Math.ceil(Math.sqrt(units.length));
  const rows = horizontal ? Math.ceil(units.length / capacity) : Math.min(capacity, units.length);
  const columns = horizontal ? Math.min(capacity, units.length) : Math.ceil(units.length / capacity);
  const positioned = new Map(units.map((node, index) => {
    let col = horizontal ? index % capacity : Math.floor(index / capacity);
    let row = horizontal ? Math.floor(index / capacity) : index % capacity;
    if (hint.direction === "RL") col = columns - 1 - col;
    if (hint.direction === "BT") row = rows - 1 - row;
    return [node.id, { ...node, x: col * (width + graph.horizontalGap), y: row * (height + graph.verticalGap) }];
  }));
  const nodes = graph.nodes.map(node => positioned.get(node.id)!);
  return { ...graph, nodes, width: Math.max(...nodes.map(node => node.x + node.width)),
    height: Math.max(...nodes.map(node => node.y + node.height)) };
}
