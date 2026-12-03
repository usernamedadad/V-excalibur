import type { DiagramDocument } from "../diagram/ir/types";
import type { LayoutGraph } from "../diagram/layout/types";
import type { DiagramSceneSourceRef, SceneElement, SceneSemanticRole, SceneText } from "./types";

type Draft = SceneElement extends infer E ? E extends SceneElement ? Omit<E, "order"> : never : never;
const tones = {
  neutral: ["#f5f6f8", "#63738a"], "accent-1": ["#eff5fb", "#3e6c99"],
  "accent-2": ["#eff7ef", "#3e7857"], "accent-3": ["#fbf5e8", "#9a702e"], "accent-4": ["#f1f3f8", "#65738c"],
};
const id = (source: string, role: string) => `af-${source}-${role}`.replace(/[^a-zA-Z0-9_-]/g, "-");

export function canvasRegionElements(document: DiagramDocument, graph: LayoutGraph): Draft[] {
  const result: Draft[] = [];
  for (const container of graph.containers) {
    const [fill, stroke] = tones[container.paletteRole ?? "neutral"];
    const groupIds = container.parentId ? [id(container.id, "group"), id(container.parentId, "group")] : [id(container.id, "group")];
    const role = container.sourceKind === "node" ? "node" : "container";
    result.push({ id: id(container.id, "shape"), type: "shape", shape: "rectangle",
      x: container.x, y: container.y, width: container.width, height: container.height, groupIds,
      style: { backgroundColor: fill, strokeColor: stroke, strokeWidth: 1.5, roughness: 1, fillStyle: "solid", roundness: { type: 3 } },
      sourceRef: ref(document, container.id, role) });
    result.push(label(document, container.id, role === "node" ? "node-title" : "container-title",
      container.titleLines?.join("\n") ?? container.label, container.x + 24, container.y + 22,
      container.headingFontSize ?? 24, stroke, groupIds));
    if (container.descriptionLines?.length) result.push(label(document, container.id, "node-description",
      container.descriptionLines.join("\n"), container.x + 24, container.y + 32 + (container.headingHeight ?? 30), 16, "#526174", groupIds));
  }
  result.push(...canvasNodeElements(document, graph));
  return result;
}

export function canvasNodeElements(document: DiagramDocument, graph: LayoutGraph): Draft[] {
  const result: Draft[] = [];
  for (const node of graph.nodes) {
    const region = graph.containers.find(container => container.id === node.parentId);
    const groups = [id(node.id, "group"), ...(region ? [id(region.id, "group"), ...(region.parentId ? [id(region.parentId, "group")] : [])] : [])];
    const isItem = node.presentation === "item";
    if (!isItem) result.push({ id: id(node.id, "shape"), type: "shape", shape: "ellipse",
      x: node.x, y: node.y, width: node.width, height: node.height, groupIds: groups,
      style: { backgroundColor: "#edf5ee", strokeColor: "#426d65", strokeWidth: 1.5, roughness: 1, fillStyle: "solid" },
      sourceRef: ref(document, node.id, "node") });
    const title = node.sections.find(section => section.role === "title");
    const text = title?.lines.join("\n") ?? node.label;
    const heading = label(document, node.id, "node-title", text, isItem ? node.x : node.x + node.width / 2,
      isItem ? node.y : node.y + 20, isItem ? 20 : 28, "#34473f", groups);
    if (!isItem) heading.textAlign = "center";
    result.push(heading);
    const body = node.sections.find(section => section.role === "body");
    if (body) result.push(label(document, node.id, "node-description", body.lines.join("\n"),
      node.x + (isItem ? 0 : 24), node.y + (title?.height ?? 35) + (isItem ? 6 : 22), 16, "#64748b", groups));
    if (isItem) result.push({ id: id(node.id, "bullet"), type: "shape", shape: "ellipse", x: node.x - 17, y: node.y + 10,
      width: 4, height: 4, groupIds: groups, style: { backgroundColor: "#7c9187", strokeColor: "#7c9187", strokeWidth: 0, roughness: 0, fillStyle: "solid" },
      sourceRef: ref(document, node.id, "decoration") });
  }
  return result;
}

export function diagramTitleElement(document: DiagramDocument, graph: LayoutGraph): Draft {
  const top = Math.min(0, ...graph.nodes.map(node => node.y), ...graph.containers.map(container => container.y));
  const title = label(document, document.id, "document-title", document.intent.title, graph.width / 2, top - 74, 30, "#294f48");
  title.textAlign = "center";
  return title;
}

function ref(document: DiagramDocument, semanticId: string, role: SceneSemanticRole): DiagramSceneSourceRef {
  return { kind: "diagram", documentId: document.id, revision: document.revision, semanticId, role };
}

function label(document: DiagramDocument, semanticId: string, role: SceneSemanticRole, text: string,
  x: number, y: number, fontSize: number, color: string, groupIds?: string[]): Omit<SceneText, "order"> {
  return { id: id(semanticId, role), type: "text", text, x, y, fontFamily: 5, fontSize,
    textAlign: "left", verticalAlign: "top", groupIds, style: { strokeColor: color }, sourceRef: ref(document, semanticId, role) };
}
