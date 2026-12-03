import type { LayoutGraph, LayoutNode } from "./types";
import { buildTimeLaneCell, placeTimeLaneCell } from "./timeLaneCell";

/** A time grid is a composition family, not a relabelled flowchart ranker. */
export function canLayoutTimeLanes(graph: LayoutGraph): boolean {
  if (graph.metadata.layoutFamily !== "time-lanes" || !["LR", "RL"].includes(graph.direction)) return false;
  if (!graph.containers.length || graph.containers.some(item => item.parentId || item.kind !== "phase"
    || item.positionLocked) || graph.nodes.some(item => item.positionLocked)
    || graph.edges.some(item => item.routeLocked)) return false;
  const ids = new Set(graph.containers.map(item => item.id));
  return !graph.nodes.some(node => node.parentId && !ids.has(node.parentId));
}

export function layoutTimeLanes(input: LayoutGraph): LayoutGraph {
  if (!canLayoutTimeLanes(input)) throw new Error("Unsupported time-lane constraints");
  const graph = structuredClone(input);
  const phases = [...graph.containers].sort((a, b) => a.order - b.order);
  const members = graph.nodes.filter(node => node.parentId);
  const context = graph.nodes.filter(node => !node.parentId).sort(compareOrder);
  const tracks = [...new Set([...members].sort(compareOrder).map(node => node.laneId ?? "items"))];
  const padding = Math.max(24, graph.containerPadding);
  const gap = Math.max(48, graph.horizontalGap);
  const itemGap = Math.max(24, graph.verticalGap / 2);
  const cells = new Map(phases.map(phase => [phase.id, new Map(tracks.map(track => [track,
    buildTimeLaneCell(members.filter(node => node.parentId === phase.id && (node.laneId ?? "items") === track),
      graph.edges, itemGap)]))]));
  const columns = phases.map(phase => Math.max(260,
    ...[...cells.get(phase.id)!.values()].map(cell => cell.width + padding * 2),
    phase.label.length * 12 + padding * 2));
  const contextWidth = context.reduce((sum, node) => sum + node.width, 0) + Math.max(0, context.length - 1) * gap;
  const initialWidth = columns.reduce((sum, width) => sum + width, 0) + (phases.length - 1) * gap;
  if (contextWidth > initialWidth) columns.forEach((width, index) => {
    columns[index] = width + (contextWidth - initialWidth) / phases.length;
  });
  const contentWidth = columns.reduce((sum, width) => sum + width, 0) + (phases.length - 1) * gap;
  let contextX = padding + (contentWidth - contextWidth) / 2;
  for (const node of context) {
    node.x = contextX;
    node.y = padding;
    contextX += node.width + gap;
  }
  const phaseY = context.length ? padding + Math.max(...context.map(node => node.height)) + gap : padding;
  const header = Math.max(...phases.map(phase => phase.titleHeight));
  const rows = tracks.map(track => Math.max(80, ...phases.map(phase => cells.get(phase.id)!.get(track)!.height)));
  const height = header + padding * 2 + rows.reduce((sum, row) => sum + row, 0) + Math.max(0, tracks.length - 1) * itemGap;
  let x = padding;
  phases.forEach((phase, index) => {
    const width = columns[index];
    const columnX = graph.direction === "RL" ? padding * 2 + contentWidth - x - width : x;
    Object.assign(phase, { x: columnX, y: phaseY, width, height, titleHeight: header });
    let y = phase.y + header + padding;
    tracks.forEach((track, row) => {
      placeTimeLaneCell(cells.get(phase.id)!.get(track)!, columnX + padding, y,
        width - padding * 2, itemGap, graph.direction === "RL");
      y += rows[row] + itemGap;
    });
    x += width + gap;
  });
  return { ...graph, width: contentWidth + padding * 2, height: phaseY + height + padding,
    metadata: { ...graph.metadata, engine: "specialized", engineVersion: "time-lanes-1" } };
}

function compareOrder(a: LayoutNode, b: LayoutNode): number {
  return a.order - b.order || a.id.localeCompare(b.id);
}
