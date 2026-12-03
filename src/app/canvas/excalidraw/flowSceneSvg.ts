import { exportToSvg, getCommonBounds } from "@excalidraw/excalidraw";
import type { ExcalidrawArrowElement, NonDeletedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";
import { flowArrow, singlePassArrowPath } from "./flowArrowPath";

const previewPadding = 16;

export async function renderFlowScene(elements: readonly NonDeletedExcalidrawElement[], app: AppState, files: BinaryFiles) {
  const arrows = new Map<string, ExcalidrawArrowElement>();
  const colors = new Set(elements.flatMap(element => [element.strokeColor.toLowerCase(), element.backgroundColor.toLowerCase()]));
  let marker = 1;
  // The SDK's SVG does not identify unlabelled arrows. Mark their strokes in the export copy.
  const copies = elements.map(element => {
    if (!flowArrow(element)) return element;
    let color: string;
    do { color = `#${(marker++).toString(16).padStart(6, "0")}`; } while (colors.has(color));
    arrows.set(color, element);
    return { ...element, strokeColor: color };
  });
  const frames = new Set(elements.filter(element => element.type === "frame" || element.type === "magicframe").map(element => element.id));
  const [left, top] = getCommonBounds(elements.filter(element => frames.has(element.id) || !element.frameId || !frames.has(element.frameId)));
  const svg = await exportToSvg({
    elements: copies,
    files,
    exportPadding: previewPadding,
    skipInliningFonts: true,
    appState: {
      exportBackground: false,
      exportEmbedScene: false,
      exportWithDarkMode: app.theme === "dark",
      frameRendering: { ...app.frameRendering, name: false },
    },
  });
  const shafts = new Set<string>();
  for (const node of svg.querySelectorAll("[stroke], [fill]")) {
    const stroke = node.getAttribute("stroke")?.toLowerCase();
    const fill = node.getAttribute("fill")?.toLowerCase();
    const arrow = stroke ? arrows.get(stroke) : undefined;
    if (arrow) node.setAttribute("stroke", arrow.strokeColor);
    const filledArrow = fill ? arrows.get(fill) : undefined;
    if (filledArrow) node.setAttribute("fill", filledArrow.strokeColor);
    const path = node.getAttribute("d");
    if (!arrow || node.localName !== "path" || !path || shafts.has(arrow.id)) continue;
    shafts.add(arrow.id);
    node.setAttribute("d", singlePassArrowPath(path));
    node.setAttribute("data-flow-pattern", arrow.strokeStyle);
    node.setAttribute("data-flow-reverse", String(Boolean(arrow.startArrowhead && !arrow.endArrowhead)));
    node.setAttribute("data-arrow-id", arrow.id);
    node.classList.add("flow-preview-path");
  }
  if (!shafts.size) throw new Error("No drawable connector shafts");
  return { svg, left: left - previewPadding, top: top - previewPadding };
}
