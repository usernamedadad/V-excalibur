import type { LayoutEdge, LayoutGraph } from "./types";
import { matchMessageReturns } from "../plugins/sequence/messages";

export interface SequenceGuide {
  id: string;
  semanticId: string;
  kind: "lifeline" | "activation";
  x: number;
  y: number;
  width: number;
  height: number;
}

export function buildSequenceGuides(graph: LayoutGraph): SequenceGuide[] {
  if (graph.metadata.layoutStrategy !== "sequence") return [];
  const guides: SequenceGuide[] = graph.nodes.map((node) => ({
    id: `${node.id}-lifeline`,
    semanticId: node.id,
    kind: "lifeline",
    x: node.x + node.width / 2,
    y: node.y + node.height,
    width: 1,
    height: Math.max(40, graph.height - node.y - node.height - 24),
  }));
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const ordered = graph.edges.filter((edge) => edge.points.length >= 2
    && edge.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))
    && nodes.has(edge.sourceId) && nodes.has(edge.targetId))
    .sort((left, right) => messageY(left) - messageY(right));
  const returns = matchMessageReturns(ordered);
  for (const edge of ordered) {
    if (!/^(?:call|create)$/i.test(edge.kind)) continue;
    const target = nodes.get(edge.targetId);
    if (!target) continue;
    const startY = edge.points.at(-1)!.y;
    const returned = returns.get(edge.id);
    const endY = returned ? messageY(returned) : startY + 44;
    guides.push({
      id: `${edge.id}-activation`,
      semanticId: edge.id,
      kind: "activation",
      x: target.x + target.width / 2 - 6,
      y: startY,
      width: 12,
      height: Math.max(20, endY - startY),
    });
  }
  return guides;
}

function messageY(edge: LayoutEdge): number {
  return edge.points[0]?.y ?? Number.MAX_SAFE_INTEGER;
}
