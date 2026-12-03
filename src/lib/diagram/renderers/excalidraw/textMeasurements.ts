"use client";

import { loadSkeletonFonts } from "@/lib/converter/loadSkeletonFonts";
import type { DiagramDocument } from "../../ir/types";
import type { AutoFlowElementData } from "./types";
import { calculateSemanticNodeSize, createBrowserTextWidthMeasurer, measureTextBlock, type ExcalidrawTextMeasurements } from "../../layout/textMetrics";
import { inferKnowledgeContainment } from "../../composition/presentation";
import { measuredCanvasRegionWidth } from "../../layout/canvasRegions";

/** Measure on the main thread, transfer numbers to the existing layout Worker. */
export async function measureExcalidrawText(source: DiagramDocument): Promise<ExcalidrawTextMeasurements> {
  const { FONT_FAMILY, convertToExcalidrawElements } = await import("@excalidraw/excalidraw");
  convertToExcalidrawElements([{ type: "text", x: 0, y: 0, text: "Aa中文", fontFamily: 5, fontSize: 20 }]);
  const sources = [...source.semantic.nodes, ...source.semantic.containers];
  const prior = (source.projections.excalidraw?.elements ?? []) as (Record<string, unknown> & { customData?: { autoflow?: AutoFlowElementData } })[];
  await loadSkeletonFonts([
    ...prior.filter(element => element.type === "text").map(element => ({ type: "text", text: String(element.text ?? ""), fontFamily: typeof element.fontFamily === "number" ? element.fontFamily : 5 })),
    { type: "text", text: source.intent.title },
    ...sources.map(node => ({ type: "text", text: `${node.label}\n${"description" in node ? node.description || "" : node.data?.description || ""}` })),
    ...source.semantic.edges.map(edge => ({ type: "text", text: edge.label || "" })),
  ], FONT_FAMILY);
  const browserMeasure = createBrowserTextWidthMeasurer();
  const forRole = (id: string, role: string) => {
    const old = prior.find(element => element.type === "text" && element.customData?.autoflow?.semanticId === id && element.customData.autoflow.role === role);
    const name = Object.keys(FONT_FAMILY).find(key => FONT_FAMILY[key as keyof typeof FONT_FAMILY] === old?.fontFamily);
    const fontFamily = name && name !== "Excalifont" ? `"${name}", sans-serif` : '"Excalifont", "Xiaolai", sans-serif';
    return (text: string, style: { fontSize: number }) => browserMeasure(text, { fontSize: style.fontSize, fontWeight: 400, fontFamily });
  };
  const presentation = source.intent.canvas ?? inferKnowledgeContainment(source);
  const regionIds = new Set(presentation?.regions.map(region => region.sourceId));
  const containerIds = new Set(source.semantic.containers.map(container => container.id));
  const canvas: ExcalidrawTextMeasurements["canvas"] = {};
  for (const node of sources) {
    const fontSize = regionIds.has(node.id) ? presentation?.layout === "modules" ? 20 : 24 : node.id === presentation?.anchorId ? 28 : 20;
    const description = "description" in node ? node.description : node.data?.description;
    canvas[node.id] = {
      label: measureTextBlock(node.label, { fontSize, maxWidth: 320, lineHeight: 1.25 },
        forRole(node.id, containerIds.has(node.id) ? "container-title" : "node-title")),
      ...(typeof description === "string" && description ? {
        description: measureTextBlock(description, { fontSize: 16, maxWidth: 320, lineHeight: 1.25 }, forRole(node.id, "node-description")),
      } : {}),
    };
  }
  if (presentation?.layout === "nested" && presentation.anchorId) {
    const anchor = sources.find(node => node.id === presentation.anchorId)!;
    const columns = Math.min(3, Math.ceil(Math.sqrt(presentation.regions.length)));
    const width = Math.max(...presentation.regions.map(region => measuredCanvasRegionWidth(region, { nodes: {}, canvas })));
    const maxWidth = columns * width + (columns - 1) * 36;
    const description = "description" in anchor ? anchor.description : anchor.data?.description;
    canvas[anchor.id] = {
      label: measureTextBlock(anchor.label, { fontSize: 28, maxWidth, lineHeight: 1.25 },
        forRole(anchor.id, containerIds.has(anchor.id) ? "container-title" : "node-title")),
      ...(typeof description === "string" && description ? {
        description: measureTextBlock(description, { fontSize: 16, maxWidth, lineHeight: 1.25 }, forRole(anchor.id, "node-description")),
      } : {}),
    };
  }
  return { canvas, containers: Object.fromEntries(source.semantic.containers.map(container =>
    [container.id, measureTextBlock(container.label, { fontSize: presentation?.layout === "modules" ? 20 : 16, maxWidth: 240, lineHeight: 1.25 }, forRole(container.id, "container-title"))])),
    labels: Object.fromEntries(source.semantic.edges.filter(edge => edge.label).map(edge =>
    [edge.id, measureTextBlock(edge.label!, { fontSize: 13, maxWidth: 180, lineHeight: 1.25 }, forRole(edge.id, "edge-label"))])),
    nodes: Object.fromEntries(source.semantic.nodes.map(node => [node.id,
    calculateSemanticNodeSize(node, (text, style) => forRole(node.id, style.fontSize === 16 ? "node-title" : node.description === text ? "node-description" : "member")(text, style), { lineHeight: 1.25, includeDescription: true }),
  ])) };
}
