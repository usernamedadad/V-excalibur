import type { LayoutEdge, LayoutNode } from "./types";

export interface TimeLaneCell {
  rows: LayoutNode[][];
  width: number;
  height: number;
}

/** Only real local control/hierarchy can establish parallel layers.
 * Dependencies, cycles and incomplete local structure must not invent precedence.
 */
export function buildTimeLaneCell(nodes: LayoutNode[], edges: LayoutEdge[], gap: number): TimeLaneCell {
  const sorted = [...nodes].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  const layers = localLayers(sorted, edges);
  const rows = layers?.some(row => row.length > 1) ? layers : sorted.map(node => [node]);
  return { rows, width: Math.max(0, ...rows.map(row => rowWidth(row, gap))),
    height: rows.reduce((sum, row) => sum + Math.max(...row.map(node => node.height)), 0)
      + Math.max(0, rows.length - 1) * gap };
}

export function placeTimeLaneCell(cell: TimeLaneCell, x: number, y: number, width: number,
  gap: number, reverse: boolean): void {
  let rowY = y;
  for (const row of cell.rows) {
    const total = rowWidth(row, gap);
    // A temporal column uses one reading edge, not a different centre-aligned
    // inset for every label width. Mirror that edge for right-to-left grids.
    let cursor = reverse ? x + width - total : x;
    for (const node of reverse ? [...row].reverse() : row) {
      node.x = cursor;
      node.y = rowY;
      cursor += node.width + gap;
    }
    rowY += Math.max(...row.map(node => node.height)) + gap;
  }
}

function localLayers(nodes: LayoutNode[], edges: LayoutEdge[]): LayoutNode[][] | undefined {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const local = edges.filter(edge => edge.directed && byId.has(edge.sourceId) && byId.has(edge.targetId)
    && ["control", "hierarchy"].includes(String(edge.data?.relationRole ?? edge.kind)));
  const incident = new Set(local.flatMap(edge => [edge.sourceId, edge.targetId]));
  if (nodes.some(node => !incident.has(node.id))) return undefined;
  const incoming = new Map(nodes.map(node => [node.id, 0]));
  const outgoing = new Map(nodes.map(node => [node.id, [] as string[]]));
  for (const edge of local) {
    incoming.set(edge.targetId, incoming.get(edge.targetId)! + 1);
    outgoing.get(edge.sourceId)!.push(edge.targetId);
  }
  const rank = new Map(nodes.map(node => [node.id, 0]));
  const queue = nodes.filter(node => incoming.get(node.id) === 0);
  let visited = 0;
  for (let index = 0; index < queue.length; index += 1) {
    const node = queue[index];
    visited += 1;
    for (const target of outgoing.get(node.id)!) {
      rank.set(target, Math.max(rank.get(target)!, rank.get(node.id)! + 1));
      incoming.set(target, incoming.get(target)! - 1);
      if (incoming.get(target) === 0) queue.push(byId.get(target)!);
    }
  }
  if (visited !== nodes.length) return undefined;
  const rows: LayoutNode[][] = [];
  for (const node of nodes) (rows[rank.get(node.id)!] ??= []).push(node);
  return rows;
}

function rowWidth(row: LayoutNode[], gap: number): number {
  return row.reduce((sum, node) => sum + node.width, 0) + Math.max(0, row.length - 1) * gap;
}
