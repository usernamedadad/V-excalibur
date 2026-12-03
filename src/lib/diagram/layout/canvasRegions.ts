import type { DiagramDocument } from "../ir/types";
import type { CanvasPresentation } from "../composition/presentation";
import type { ExcalidrawTextMeasurements } from "./textMetrics";
import type { LayoutContainer, LayoutGraph, LayoutNode } from "./types";

const palettes = ["accent-1", "accent-2", "accent-3", "accent-4"] as const;

/** Existing semantic hierarchy is expressed by readable regions, not repeated boxes/edges. */
export function layoutCanvasRegions(
  input: LayoutGraph, document: DiagramDocument, presentation: CanvasPresentation,
  measurements: ExcalidrawTextMeasurements,
): LayoutGraph {
  const graph = structuredClone(input);
  const regionIds = new Set(presentation.regions.map(region => region.sourceId));
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const items = new Set(presentation.regions.flatMap(region => region.itemIds));
  const containers: LayoutContainer[] = presentation.regions.map((region, order) => {
    const node = nodes.get(region.sourceId);
    const container = graph.containers.find(item => item.id === region.sourceId);
    const heading = measurements.canvas[region.sourceId];
    const titleHeight = 40 + (heading?.label.height ?? 30) + (heading?.description ? heading.description.height + 10 : 0);
    let height = titleHeight;
    const width = measuredCanvasRegionWidth(region, measurements);
    for (const id of region.itemIds) {
      const item = nodes.get(id)!;
      const measured = measurements.canvas[id];
      item.presentation = "item";
      item.parentId = region.sourceId;
      item.width = Math.max(measured.label.width, measured.description?.width ?? 0);
      item.height = measured.label.height + (measured.description ? measured.description.height + 6 : 0);
      item.sections = [{ role: "title", lines: measured.label.lines, height: measured.label.height }];
      if (measured.description) item.sections.push({ role: "body", lines: measured.description.lines, height: measured.description.height + 6 });
      height += item.height + 18;
    }
    return { id: region.sourceId, kind: "region", label: node?.label ?? container!.label,
      sourceKind: node ? "node" : "container", x: 0, y: 0, width, height: height + 12,
      titleHeight, titleLines: heading?.label.lines, descriptionLines: heading?.description?.lines,
      headingHeight: heading?.label.height, positionLocked: node?.positionLocked ?? container?.positionLocked ?? false, order,
      paletteRole: palettes[order % palettes.length] };
  });
  const width = Math.max(...containers.map(container => container.width));
  const height = Math.max(...containers.map(container => container.height));
  containers.forEach(container => { container.width = width; container.height = height; });
  const anchorNode = presentation.anchorId ? nodes.get(presentation.anchorId) : undefined;
  const anchorContainer = graph.containers.find(container => container.id === presentation.anchorId);
  const anchor: LayoutNode | undefined = anchorNode ?? (presentation.layout === "nested" && anchorContainer
    ? { ...anchorContainer, sections: [], ports: [] } : undefined);
  if (anchor) {
    const measured = measurements.canvas[anchor.id];
    anchor.presentation = "card";
    anchor.width = Math.max(220, measured.label.width + 64, (measured.description?.width ?? 0) + 64);
    anchor.height = Math.max(84, measured.label.height + (measured.description?.height ?? 0) + 44);
    anchor.sections = [{ role: "title", lines: measured.label.lines, height: measured.label.height }];
    if (measured.description) anchor.sections.push({ role: "body", lines: measured.description.lines, height: measured.description.height + 6 });
  }
  const nestedHeading = presentation.layout === "nested" && anchor ? measurements.canvas[anchor.id] : undefined;
  const nestedTitleHeight = nestedHeading
    ? 40 + nestedHeading.label.height + (nestedHeading.description ? nestedHeading.description.height + 10 : 0)
    : undefined;
  const size = presentation.layout === "around" && anchor
    ? arrangeAround(containers, anchor, width, height)
    : arrangeGrid(containers, anchor, width, height, nestedTitleHeight);
  for (const [index, region] of presentation.regions.entries()) {
    const container = containers[index];
    let y = container.y + container.titleHeight + 12;
    for (const id of region.itemIds) {
      const node = nodes.get(id)!;
      node.x = container.x + 42; node.y = y;
      y += node.height + 18;
    }
  }
  const extras = graph.nodes.filter(node => !items.has(node.id) && !regionIds.has(node.id) && node !== anchor);
  let extraX = 0;
  for (const node of extras) { node.x = extraX; node.y = size.height + 64; extraX += node.width + 48; }
  const containedEdgeIds = graph.edges.filter(edge => presentation.regions.some(region =>
    edge.kind === "hierarchy" && edge.sourceId === region.sourceId && region.itemIds.includes(edge.targetId))).map(edge => edge.id);
  if (presentation.layout === "nested" && anchor) {
    containedEdgeIds.push(...graph.edges.filter(edge => edge.kind === "hierarchy" && edge.sourceId === anchor.id && regionIds.has(edge.targetId)).map(edge => edge.id));
    anchor.x = 0; anchor.y = 0; anchor.width = size.width; anchor.height = size.height;
    containers.forEach(container => { container.parentId = anchor.id; });
    containers.unshift({ id: anchor.id, kind: "region", sourceKind: anchorNode ? "node" : "container", label: anchor.label,
      x: 0, y: 0, width: size.width, height: size.height, titleHeight: nestedTitleHeight!,
      titleLines: nestedHeading!.label.lines, descriptionLines: nestedHeading!.description?.lines,
      headingHeight: nestedHeading!.label.height, headingFontSize: 28, positionLocked: anchor.positionLocked,
      order: -1, paletteRole: "neutral" });
  }
  graph.nodes = graph.nodes.filter(node => !regionIds.has(node.id) && !(presentation.layout === "nested" && node === anchor));
  graph.containers = [...graph.containers.filter(container => !regionIds.has(container.id)
    && !(presentation.layout === "nested" && container.id === anchor?.id)), ...containers];
  graph.edges = graph.edges.filter(edge => !containedEdgeIds.includes(edge.id));
  graph.width = Math.max(size.width, extraX);
  graph.containerPadding = 12;
  graph.height = size.height + (extras.length ? Math.max(...extras.map(node => node.height)) + 64 : 0);
  graph.metadata = { ...graph.metadata, engine: "specialized", engineVersion: "canvas-regions-1", containedEdgeIds, handDrawnText: true };
  // Positions from a prior native scene are authoritative when the user has locked them.
  for (const current of [...graph.containers, ...graph.nodes]) {
    const previous = [...input.nodes, ...input.containers].find(node => node.id === current.id);
    const lock = document.constraints.locks.find(lock => lock.elementId === current.id);
    if (lock?.size && previous) { current.width = previous.width; current.height = previous.height; }
    if (!previous?.positionLocked) continue;
    const dx = previous.x - current.x;
    const dy = previous.y - current.y;
    if (graph.containers.includes(current as LayoutContainer)) translateChildren(graph, current.id, dx, dy);
    current.x = previous.x; current.y = previous.y; current.positionLocked = true;
  }
  return graph;
}

export function measuredCanvasRegionWidth(region: CanvasPresentation["regions"][number], measurements: ExcalidrawTextMeasurements): number {
  const heading = measurements.canvas[region.sourceId];
  return Math.max(300, (heading?.label.width ?? 0) + 56, (heading?.description?.width ?? 0) + 56,
    ...region.itemIds.map(id => Math.max(measurements.canvas[id].label.width, measurements.canvas[id].description?.width ?? 0) + 76));
}

function translateChildren(graph: LayoutGraph, parentId: string, dx: number, dy: number) {
  const parents = new Set([parentId]);
  for (const container of graph.containers) {
    if (!container.parentId || !parents.has(container.parentId)) continue;
    container.x += dx; container.y += dy; parents.add(container.id);
  }
  for (const node of graph.nodes) {
    if (!node.parentId || !parents.has(node.parentId)) continue;
    node.x += dx; node.y += dy;
  }
}

function arrangeAround(containers: LayoutContainer[], anchor: LayoutNode, width: number, height: number) {
  const rows = Math.ceil(containers.length / 2);
  const gap = 48;
  const totalHeight = rows * height + Math.max(0, rows - 1) * gap;
  const centerGap = 92;
  anchor.x = width + centerGap;
  anchor.y = (totalHeight - anchor.height) / 2;
  containers.forEach((container, index) => {
    const side = index % 2;
    const sideCount = Math.ceil((containers.length - side) / 2);
    const offset = (totalHeight - (sideCount * height + (sideCount - 1) * gap)) / 2;
    container.x = side === 0 ? 0 : width + centerGap * 2 + anchor.width;
    container.y = Math.floor(index / 2) * (height + gap) + offset;
  });
  return { width: width * 2 + anchor.width + centerGap * 2, height: totalHeight };
}

function arrangeGrid(containers: LayoutContainer[], anchor: LayoutNode | undefined, width: number, height: number,
  nestedTitleHeight?: number) {
  const columns = Math.min(3, Math.ceil(Math.sqrt(containers.length)));
  const inset = nestedTitleHeight === undefined ? 0 : 24;
  const top = nestedTitleHeight === undefined ? anchor ? anchor.height + 36 : 0 : nestedTitleHeight + 24;
  const totalWidth = columns * width + (columns - 1) * 36 + inset * 2;
  if (anchor) { anchor.x = (totalWidth - anchor.width) / 2; anchor.y = 0; }
  containers.forEach((container, index) => {
    container.x = inset + (index % columns) * (width + 36);
    container.y = top + Math.floor(index / columns) * (height + 36);
  });
  return { width: totalWidth, height: top + Math.ceil(containers.length / columns) * (height + 36) - 36 + inset };
}
