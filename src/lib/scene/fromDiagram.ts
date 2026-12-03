import type { DiagramDocument, DiagramKind } from "../diagram/ir/types";
import { buildSequenceGuides } from "../diagram/layout/sequenceGuides";
import { canvasRegionElements, canvasNodeElements, diagramTitleElement } from "./canvasRegions";
import type { LayoutEdge, LayoutGraph, LayoutNode, LayoutTextSection } from "../diagram/layout/types";
import {
  SCENE_SCHEMA_VERSION,
  type DiagramSceneSourceRef,
  type SceneConnector,
  type SceneDocument,
  type SceneElement,
  type SceneSemanticRole,
  type SceneShape,
  type SceneText,
} from "./types";

const FONT_FAMILY = 5;
const NODE_COLORS = [
  { backgroundColor: "#e7f5ff", strokeColor: "#1971c2", textColor: "#145a9e" },
  { backgroundColor: "#ebfbee", strokeColor: "#2b8a3e", textColor: "#206832" },
  { backgroundColor: "#fff4e6", strokeColor: "#d9480f", textColor: "#9c3609" },
  { backgroundColor: "#f3f0ff", strokeColor: "#7048e8", textColor: "#5630b4" },
  { backgroundColor: "#fff9db", strokeColor: "#e67700", textColor: "#945000" },
];
const CONTAINER_COLORS = {
  neutral: { backgroundColor: "#f8f9fa", strokeColor: "#868e96" },
  "accent-1": { backgroundColor: "#f1f7ff", strokeColor: "#4c6ef5" },
  "accent-2": { backgroundColor: "#f3faf7", strokeColor: "#2f9e74" },
  "accent-3": { backgroundColor: "#fff9f0", strokeColor: "#e67700" },
  "accent-4": { backgroundColor: "#f8f5ff", strokeColor: "#7950f2" },
} as const;

type SceneElementDraft = SceneElement extends infer Element
  ? Element extends SceneElement ? Omit<Element, "order"> : never
  : never;

export function sceneFromDiagram(document: DiagramDocument, layout: LayoutGraph): SceneDocument {
  const elements: SceneElementDraft[] = [];
  const nodeById = new Map(layout.nodes.map(node => [node.id, node]));
  if (layout.metadata.engineVersion === "canvas-regions-1") elements.push(...canvasRegionElements(document, layout));
  else {
    for (const container of layout.containers) elements.push(...renderContainer(document, container));
    elements.push(...renderSequenceGuides(document, layout));
    for (const node of layout.nodes.filter(node => node.presentation !== "item")) elements.push(...renderNode(document, node, Boolean(layout.metadata.handDrawnText)));
    elements.push(...canvasNodeElements(document, { ...layout, nodes: layout.nodes.filter(node => node.presentation === "item") }));
  }
  if (layout.metadata.handDrawnText) elements.push(diagramTitleElement(document, layout));
  // Native open arrowheads must not be painted underneath filled target nodes.
  const edgeElements = layout.edges.flatMap(edge => renderEdge(document, edge, nodeById.get(edge.sourceId)));
  elements.push(...edgeElements.filter(element => element.type === "connector"));
  // Labels and their opaque backing go last, so other routes cannot cut through text.
  elements.push(...edgeElements.filter(element => element.type !== "connector"));
  return {
    schemaVersion: SCENE_SCHEMA_VERSION,
    id: `scene-${document.id}`,
    sourceDocumentId: document.id,
    sourceRevision: document.revision,
    width: layout.width,
    height: layout.height,
    elements: elements.map((element, order) => ({ ...element, order } as SceneElement)),
  };
}

function renderSequenceGuides(document: DiagramDocument, layout: LayoutGraph): SceneElementDraft[] {
  return buildSequenceGuides(layout).map((guide) => {
    if (guide.kind === "lifeline") return connector(document, guide.id, guide.semanticId, "decoration", [
      { x: guide.x, y: guide.y }, { x: guide.x, y: guide.y + guide.height },
    ], false, { strokeColor: "#868e96", strokeWidth: 1, strokeStyle: "dashed", roughness: 1 },
    [elementId(guide.semanticId, "group")]);
    return shape(document, guide.id, guide.semanticId, "decoration", "rectangle", guide.x, guide.y, guide.width, guide.height, {
      backgroundColor: "#f1f3f5", strokeColor: "#495057", strokeWidth: 1, fillStyle: "solid", roughness: 1,
    }, undefined, elementId(guide.id, "guide"));
  });
}

function renderContainer(document: DiagramDocument, container: LayoutGraph["containers"][number]): SceneElementDraft[] {
  const groupId = elementId(container.id, "group");
  const groupIds = (document.intent.canvas?.layout === "modules" || document.intent.moduleLayout) && container.parentId
    ? [groupId, elementId(container.parentId, "group")] : [groupId];
  const colors = CONTAINER_COLORS[container.paletteRole ?? "neutral"];
  const result: SceneElementDraft[] = [
    shape(document, container.id, container.id, "container", "rectangle", container.x, container.y, container.width, container.height, {
      ...colors, strokeStyle: document.intent.canvas?.layout === "modules" ? "solid" : "dashed", strokeWidth: 1,
      ...(document.intent.canvas?.layout === "modules" ? { roundness: { type: 3 as const } } : {}),
      fillStyle: "solid", roughness: 1, opacity: 70,
    }, groupIds),
    text(document, container.id, container.id, "container-title", container.titleLines?.join("\n") ?? container.label, container.x + 18, container.y + 12, {
      fontSize: document.intent.canvas?.layout === "modules" ? 20 : 16, fontWeight: 600, strokeColor: "#343a40",
    }, groupIds),
  ];
  if (container.descriptionLines?.length) result.push(text(document, `${container.id}:description`, container.id, "node-description",
    container.descriptionLines.join("\n"), container.x + 18,
    container.y + 12 + (container.headingHeight ?? (container.titleLines?.length ?? 1) * 20) + 8,
    { fontSize: 16, strokeColor: "#495057" }, groupIds));
  return result;
}

function renderNode(document: DiagramDocument, node: LayoutNode, handDrawn = false): SceneElementDraft[] {
  const groupId = elementId(node.id, "group");
  const result: SceneElementDraft[] = [shape(document, node.id, node.id, "node", nodeShape(node.kind, document.kind), node.x, node.y, node.width, node.height, {
    backgroundColor: nodeColors(node).backgroundColor, strokeColor: nodeColors(node).strokeColor,
    fillStyle: "solid", strokeStyle: "solid", strokeWidth: nodeStrokeWidth(node.kind), roughness: handDrawn ? 1 : 0,
    roundness: handDrawn || !["architecture", "network", "class", "er", "roadmap"].includes(document.kind) ? { type: 3 } : null,
  }, [groupId])];
  if (node.kind.toLowerCase() === "final") result.push(finalStateInner(document, node, groupId));
  let cursorY = node.y + 10;
  for (let sectionIndex = 0; sectionIndex < node.sections.length; sectionIndex += 1) {
    const section = node.sections[sectionIndex];
    if (sectionIndex > 0) {
      result.push(dividerElement(document, node, section, sectionIndex, cursorY, groupId));
      cursorY += 8;
    }
    result.push(...renderSection(document, node, section, sectionIndex, cursorY, groupId));
    cursorY += section.height;
  }
  if ((document.intent.canvas?.layout === "modules" || document.intent.moduleLayout) && node.parentId) {
    const parents = new Map(document.semantic.containers.map(container => [container.id, container.parentId]));
    const groups = [groupId];
    let current: string | undefined = node.parentId;
    while (current && groups.length <= parents.size) { groups.push(elementId(current, "group")); current = parents.get(current); }
    result.forEach(element => { element.groupIds = groups; });
  }
  return result;
}

function finalStateInner(document: DiagramDocument, node: LayoutNode, groupId: string): SceneElementDraft {
  const size = Math.max(10, Math.min(node.width, node.height) - 12);
  return shape(document, node.id, node.id, "decoration", "ellipse", node.x + (node.width - size) / 2, node.y + (node.height - size) / 2, size, size, {
    backgroundColor: "#212529", strokeColor: "#212529", strokeWidth: 1, fillStyle: "solid", roughness: 1,
  }, [groupId], elementId(node.id, "final-inner"));
}

function renderSection(document: DiagramDocument, node: LayoutNode, section: LayoutTextSection, sectionIndex: number, y: number, groupId: string): SceneElementDraft[] {
  const role = section.role === "title" ? "node-title" : section.role === "body" ? "node-description" : "member";
  const fontSize = role === "node-title" ? 16 : 14;
  const singleTitle = role === "node-title" && node.sections.length === 1;
  const entries = role === "node-title" || role === "node-description"
    ? [{ text: section.lines.join("\n"), index: 0, height: section.height }]
    : section.entries ?? section.lines.map((line, index) => ({ text: line, index, height: fontSize * 1.35 }));
  let cursor = y;
  return entries.map((entry) => {
    const x = role === "node-title" ? node.x + node.width / 2 : node.x + 18;
    let textY = cursor;
    if (role === "node-title") {
      textY = singleTitle ? node.y + node.height / 2 : cursor + entry.height / 2;
    }
    const element = text(document, node.id, node.id, role, entry.text, x, textY, {
      fontSize, strokeColor: nodeColors(node).textColor,
    }, [groupId], role === "member" ? `${role}-${sectionIndex * 100 + entry.index}` : role, {
      sectionRole: section.role, memberIndex: sectionIndex * 100 + entry.index,
      memberFormat: "semantic-entry",
    });
    if (role === "node-title") {
      element.textAlign = "center";
      element.verticalAlign = "middle";
    }
    cursor += entry.height;
    return element;
  });
}

function dividerElement(document: DiagramDocument, node: LayoutNode, section: LayoutTextSection, index: number, y: number, groupId: string): SceneElementDraft {
  return connector(document, node.id, node.id, "divider", [
    { x: node.x + 10, y }, { x: node.x + node.width - 10, y },
  ], false, { strokeColor: "#adb5bd", strokeWidth: 1, roughness: 1 }, [groupId], elementId(node.id, `divider-${index}`), {
    sectionRole: section.role,
  });
}

function renderEdge(document: DiagramDocument, edge: LayoutEdge, sourceNode?: LayoutNode): SceneElementDraft[] {
  const first = edge.points[0] || { x: 0, y: 0 };
  const points = edge.points.length >= 2 ? edge.points : [first, { x: first.x + 1, y: first.y + 1 }];
  const cardinality = relationshipArrowheads(edge);
  const sourceColors = sourceNode ? nodeColors(sourceNode) : undefined;
  const color = sourceColors?.textColor === "#ffffff" ? sourceColors.strokeColor : sourceColors?.textColor ?? "#475569";
  const result: SceneElementDraft[] = [connector(document, edge.id, edge.id, "edge", points, edge.directed || Boolean(cardinality.start || cardinality.end), {
    strokeColor: color, strokeWidth: edge.kind === "dependency" ? 1 : 2,
    strokeStyle: ["dependency", "realization", "return"].includes(edge.kind) ? "dashed" : "solid",
    roughness: 0, roundness: { type: 2 },
  }, undefined, elementId(edge.id, "edge"), undefined, {
    ...(document.kind === "sequence" ? {} : {
      sourceBinding: { elementId: elementId(edge.sourceId, "shape") },
      targetBinding: { elementId: elementId(edge.targetId, "shape") },
    }),
    startArrowhead: cardinality.start !== undefined ? cardinality.start : (edge.kind === "bidirectional" ? "arrow" : null),
    endArrowhead: cardinality.end !== undefined ? cardinality.end : (edge.directed ? arrowhead(edge.kind) : null),
  })];
  if (edge.label && edge.labelBounds) {
    const bounds = edge.labelBounds;
    const groupId = elementId(edge.id, "label-group");
    result.push(shape(document, edge.id, edge.id, "decoration", "rectangle",
      bounds.x - 4, bounds.y - 2, bounds.width + 8, bounds.height + 4,
      { backgroundColor: "#ffffff", strokeColor: "transparent", strokeWidth: 0, roughness: 0, fillStyle: "solid" },
      [groupId], elementId(edge.id, "label-backing")));
    result.push(text(document, edge.id, edge.id, "edge-label", edge.labelMeasurement?.lines.join("\n") ?? edge.label, edge.labelBounds.x, edge.labelBounds.y, {
      fontSize: 13, strokeColor: color,
    }, [groupId]));
  }
  return result;
}

function shape(document: DiagramDocument, idSource: string, semanticId: string, role: SceneSemanticRole, shapeKind: SceneShape["shape"], x: number, y: number, width: number, height: number, style: SceneShape["style"], groupIds?: string[], id = elementId(idSource, "shape")): Omit<SceneShape, "order"> {
  return { id, type: "shape", shape: shapeKind, x, y, width, height, style, groupIds, sourceRef: sourceRef(document, semanticId, role) };
}

function text(document: DiagramDocument, idSource: string, semanticId: string, role: SceneSemanticRole, value: string, x: number, y: number, style: SceneText["style"] & { fontSize?: number; fontWeight?: number }, groupIds?: string[], suffix: string = role, extra: Partial<DiagramSceneSourceRef> = {}): Omit<SceneText, "order"> {
  const { fontSize, fontWeight, ...sceneStyle } = style || {};
  return {
    id: elementId(idSource, suffix), type: "text", text: value, x, y, groupIds,
    fontFamily: FONT_FAMILY, fontSize, fontWeight, textAlign: "left", verticalAlign: "top",
    style: { ...sceneStyle, roughness: 0 }, sourceRef: { ...sourceRef(document, semanticId, role), ...extra },
  };
}

function connector(document: DiagramDocument, idSource: string, semanticId: string, role: SceneSemanticRole, points: SceneConnector["points"], directed: boolean, style: SceneConnector["style"], groupIds?: string[], id = elementId(idSource, role === "edge" ? "edge" : "guide"), extraSource: Partial<DiagramSceneSourceRef> = {}, extra: Partial<SceneConnector> = {}): Omit<SceneConnector, "order"> {
  const first = points[0] || { x: 0, y: 0 };
  return { id, type: "connector", x: first.x, y: first.y, points, directed, style, groupIds, sourceRef: { ...sourceRef(document, semanticId, role), ...extraSource }, ...extra };
}

function sourceRef(document: DiagramDocument, semanticId: string, role: SceneSemanticRole): DiagramSceneSourceRef {
  return { kind: "diagram", documentId: document.id, revision: document.revision, semanticId, role };
}

function nodeColors(node: LayoutNode) {
  const kind = node.kind.toLowerCase();
  if (kind === "initial" || kind === "fork" || kind === "join") return { backgroundColor: "#212529", strokeColor: "#212529", textColor: "#ffffff" };
  if (kind === "final") return { backgroundColor: "#ffffff", strokeColor: "#212529", textColor: "#212529" };
  return NODE_COLORS[stableColorIndex(node.id)];
}

function relationshipArrowheads(edge: LayoutEdge): { start?: string | null; end?: string | null } {
  if (edge.kind === "composition") return { start: "diamond", end: null };
  if (edge.kind === "aggregation") return { start: "diamond_outline", end: null };
  return { start: cardinalityArrowhead(edge.data?.sourceCardinality), end: cardinalityArrowhead(edge.data?.targetCardinality) };
}

function cardinalityArrowhead(value: unknown): string | undefined {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "1" || normalized === "1..1") return "crowfoot_one";
  if (normalized === "1..*" || normalized === "1..n") return "crowfoot_one_or_many";
  if (normalized === "0..*" || normalized === "*" || normalized === "n") return "crowfoot_many";
  if (normalized === "0..1") return "circle_outline";
  return undefined;
}

function nodeShape(kind: string, diagramKind: DiagramKind): SceneShape["shape"] {
  const normalized = kind.toLowerCase();
  if (diagramKind === "roadmap" && normalized === "milestone") return "diamond";
  if (["architecture", "network", "data-flow", "data-pipeline"].includes(diagramKind)
    && /^(?:database|db|datastore|data-store|storage|object-storage|cache)$/.test(normalized)) return "cylinder";
  if (/decision|choice|merge/.test(normalized)
    || /gateway/.test(normalized) && ["flowchart", "activity", "bpmn", "swimlane"].includes(diagramKind)) return "diamond";
  if (/^(?:start|end|initial|final|event|actor|start-event|end-event|intermediate-event|cloud|router)$/.test(normalized)) return "ellipse";
  return "rectangle";
}

function nodeStrokeWidth(kind: string): number {
  return kind.toLowerCase() === "end-event" ? 4 : 2;
}

function arrowhead(kind: string): string {
  if (kind === "inheritance" || kind === "generalization" || kind === "realization") return "triangle_outline";
  if (kind === "composition") return "diamond";
  if (kind === "aggregation") return "diamond_outline";
  return "arrow";
}

function elementId(semanticId: string, role: string): string {
  return `af-${semanticId}-${role}`.replace(/[^a-zA-Z0-9_-]/g, "-");
}

function stableColorIndex(value: string): number {
  let hash = 0;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 31);
  return Math.abs(hash) % NODE_COLORS.length;
}
