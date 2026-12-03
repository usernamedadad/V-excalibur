import type { CanvasPresentation } from "../composition/presentation";
import type { ExcalidrawTextMeasurements } from "./textMetrics";
import type { LayoutGraph } from "./types";

/** Only explicitly unconnected items become native text. Cards and business edges remain. */
export function prepareMixedModules(graph: LayoutGraph, presentation: CanvasPresentation, measurements: ExcalidrawTextMeasurements): void {
  const itemIds = new Set(presentation.regions.flatMap(region => region.itemIds));
  for (const node of graph.nodes) {
    if (!itemIds.has(node.id)) continue;
    const measured = measurements.canvas[node.id];
    node.presentation = "item";
    node.width = Math.max(measured.label.width, measured.description?.width ?? 0) + 20;
    node.height = measured.label.height + (measured.description ? measured.description.height + 6 : 0) + 12;
    node.sections = [{ role: "title", lines: measured.label.lines, height: measured.label.height }];
    if (measured.description) node.sections.push({ role: "body", lines: measured.description.lines, height: measured.description.height });
  }
  const regions = new Set(presentation.regions.map(region => region.sourceId));
  graph.metadata.containedEdgeIds = graph.edges.filter(edge => edge.kind === "hierarchy" && regions.has(edge.sourceId) && itemIds.has(edge.targetId)).map(edge => edge.id);
  graph.edges = graph.edges.filter(edge => !graph.metadata.containedEdgeIds!.includes(edge.id));
  graph.containers.forEach((container, index) => { container.paletteRole = (["accent-1", "accent-2", "accent-3", "accent-4"] as const)[index % 4]; });
}
