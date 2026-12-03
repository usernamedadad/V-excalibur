import { cloneDiagramDocument } from "../../ir/clone";
import { parseDiagramDocument } from "../../ir/schema";
import type { DiagramDocument, SemanticEdge, SemanticNode } from "../../ir/types";
import type { AutoFlowElementData } from "./types";
import { removeMemberEntries, syncMemberLines } from "../../edit/memberText";
import { equalDocumentValue } from "../../ir/equal";
import { intentAfterNodeDeletion } from "../../composition/reconcileIntent";
import type { NativeEdgeHistory } from "./nativeEdgeHistory";
import { isStyleDecoration } from '@/lib/excalidraw/style/metadata';

type SceneElement = Record<string, unknown> & {
  id?: string;
  type?: string;
  x?: number;
  y?: number;
  text?: string;
  customData?: { autoflow?: AutoFlowElementData };
};

export function syncExcalidrawScene(
  source: DiagramDocument,
  sceneElements: SceneElement[],
  now = new Date().toISOString(),
  history?: NativeEdgeHistory,
): DiagramDocument {
  history?.remember(source);
  const document = cloneDiagramDocument(source);
  const previous = new Map((source.projections.excalidraw?.elements || [])
    .map((element) => [String(element.id || ""), element]));
  const current = sceneElements.filter((element) => element && element.id && !element.isDeleted && element.type !== "selection")
    .map((element) => ({ ...element }));
  const semanticByElementId = new Map<string, string>();
  for (const element of current) {
    const semanticId = element.customData?.autoflow?.semanticId;
    if (semanticId) semanticByElementId.set(element.id!, semanticId);
  }

  addUserNodes(document, current, semanticByElementId);
  removeDeletedGeneratedElements(document, current, source.projections.excalidraw?.elements || []);
  history?.restore(document, current);
  syncBoundUserText(document, current, previous, semanticByElementId);
  syncGeneratedText(document, current, previous);
  syncEdgeEndpoints(document, current, previous, semanticByElementId);
  syncGeometryLocks(document, current, previous);
  addUserEdges(document, current, semanticByElementId);
  reconcileCanvasMembership(document);

  const semanticChanged = !equalDocumentValue(source.semantic, document.semantic) || !equalDocumentValue(source.intent, document.intent);
  if (semanticChanged) document.revision += 1;
  document.updatedAt = now;
  document.projections.excalidraw = {
    semanticRevision: document.revision,
    updatedAt: now,
    elements: current.map((element) => withRevision(element, document.revision)),
    appState: source.projections.excalidraw?.appState,
    files: source.projections.excalidraw?.files,
  };
  const parsed = parseDiagramDocument(document);
  history?.commit(parsed);
  return parsed;
}

function syncBoundUserText(
  document: DiagramDocument, elements: SceneElement[], previous: Map<string, Record<string, unknown>>,
  semanticByElementId: Map<string, string>,
) {
  const nodes = new Map(document.semantic.nodes.filter((node) => node.kind.startsWith("user-"))
    .map((node) => [node.id, node]));
  const currentIds = new Set(elements.map((element) => element.id));
  for (const element of elements) {
    if (element.type !== "text" || element.customData?.autoflow || typeof element.text !== "string") continue;
    const containerId = element.containerId;
    const node = typeof containerId === "string" ? nodes.get(semanticByElementId.get(containerId) || "") : undefined;
    if (node) node.label = element.text;
  }
  for (const element of previous.values() as Iterable<SceneElement>) {
    if (element.type !== "text" || element.customData?.autoflow || currentIds.has(element.id)) continue;
    const containerId = element.containerId;
    const node = typeof containerId === "string" ? nodes.get(semanticByElementId.get(containerId) || "") : undefined;
    if (node) node.label = "";
  }
}

function addUserNodes(
  document: DiagramDocument,
  elements: SceneElement[],
  semanticByElementId: Map<string, string>,
) {
  const existingIds = new Set([
    ...document.semantic.nodes.map((node) => node.id),
    ...document.semantic.containers.map((container) => container.id),
  ]);
  for (const element of elements) {
    if (!isShape(element.type) || isStyleDecoration(element) || semanticByElementId.has(element.id!)) continue;
    const semanticId = uniqueUserId(element.id!, existingIds);
    const node: SemanticNode = { id: semanticId, kind: `user-${element.type}`, label: "" };
    document.semantic.nodes.push(node);
    semanticByElementId.set(element.id!, semanticId);
    element.customData = { ...element.customData, autoflow: metadata(semanticId, "node", document.revision) };
  }
}

function addUserEdges(
  document: DiagramDocument,
  elements: SceneElement[],
  semanticByElementId: Map<string, string>,
) {
  const existingIds = new Set(document.semantic.edges.map((edge) => edge.id));
  for (const element of elements) {
    if (!isEdge(element.type) || element.customData?.autoflow?.semanticId) continue;
    const startId = boundElementId(element, "start");
    const endId = boundElementId(element, "end");
    const sourceId = startId ? semanticByElementId.get(startId) : undefined;
    const targetId = endId ? semanticByElementId.get(endId) : undefined;
    if (!sourceId || !targetId) continue;
    const semanticId = uniqueUserId(element.id!, existingIds);
    const edge: SemanticEdge = {
      id: semanticId,
      kind: "user-connection",
      sourceId,
      targetId,
      directed: element.type === "arrow",
    };
    document.semantic.edges.push(edge);
    element.customData = { autoflow: metadata(semanticId, "edge", document.revision) };
  }
}

function removeDeletedGeneratedElements(
  document: DiagramDocument,
  current: SceneElement[],
  previous: Record<string, unknown>[],
) {
  if (!previous.length) return;
  const currentIds = new Set(current.map((element) => element.id));
  const deletedSemanticIds = new Set<string>();
  for (const element of previous as SceneElement[]) {
    const data = element.customData?.autoflow;
    if (!data || currentIds.has(element.id)) continue;
    const standaloneItem = data.role === "node-title" && !previous.some(previous =>
      (previous as SceneElement).customData?.autoflow?.semanticId === data.semanticId
      && (previous as SceneElement).customData?.autoflow?.role === "node");
    if (data.role === "node" || data.role === "container" || data.role === "edge" || standaloneItem) {
      deletedSemanticIds.add(data.semanticId);
    }
  }
  document.semantic.nodes = document.semantic.nodes.filter((node) => !deletedSemanticIds.has(node.id));
  document.semantic.containers = document.semantic.containers.filter((container) => !deletedSemanticIds.has(container.id));
  document.intent = intentAfterNodeDeletion(document.intent, document.semantic.nodes, document.semantic.containers);
  document.semantic.edges = document.semantic.edges.filter((edge) =>
    !deletedSemanticIds.has(edge.id) &&
    !deletedSemanticIds.has(edge.sourceId) &&
    !deletedSemanticIds.has(edge.targetId));
  for (const element of [...document.semantic.nodes, ...document.semantic.containers]) {
    if (element.parentId && deletedSemanticIds.has(element.parentId)) delete element.parentId;
  }
}

function syncGeneratedText(document: DiagramDocument, elements: SceneElement[], previous: Map<string, Record<string, unknown>>) {
  const nodes = new Map(document.semantic.nodes.map((node) => [node.id, node]));
  const containers = new Map(document.semantic.containers.map((container) => [container.id, container]));
  const memberLines = new Map<string, { index: number; text: string }[]>();
  for (const element of elements) {
    const data = element.customData?.autoflow;
    if (!data || typeof element.text !== "string") continue;
    if (data.role !== "member" && previous.get(element.id!)?.text === element.text) continue;
    if (data.role === "document-title") document.intent.title = element.text;
    else if (data.role === "node-description") {
      const node = nodes.get(data.semanticId);
      if (node) node.description = element.text;
      else {
        const container = containers.get(data.semanticId);
        if (container) container.data = { ...container.data, description: element.text };
      }
    } else if (data.role === "node-title") {
      const node = nodes.get(data.semanticId);
      if (node) node.label = element.text;
    } else if (data.role === "container-title") {
      const container = containers.get(data.semanticId);
      if (container) container.label = element.text;
    } else if (data.role === "edge-label") {
      const edge = document.semantic.edges.find((item) => item.id === data.semanticId);
      if (edge) edge.label = element.text;
    } else if (data.role === "member" && data.sectionRole) {
      const key = `${data.semanticId}::${data.sectionRole}`;
      const lines = memberLines.get(key) || [];
      lines.push({ index: data.memberIndex || 0, text: element.text });
      memberLines.set(key, lines);
    }
  }
  for (const [key, lines] of memberLines) {
    const [semanticId, sectionRole] = key.split("::");
    const node = nodes.get(semanticId);
    if (!node) continue;
    const oldRows = [...previous.values()].filter((element) => {
      const metadata = (element as SceneElement).customData?.autoflow;
      return metadata?.semanticId === semanticId && metadata.role === "member" && metadata.sectionRole === sectionRole;
    }).map((element) => ({
      index: (element as SceneElement).customData!.autoflow!.memberIndex || 0,
      text: String(element.text || ""),
    }));
    const perMember = elements.some((element) => element.customData?.autoflow?.semanticId === semanticId
      && element.customData?.autoflow?.memberFormat === "semantic-entry");
    node.data = syncMemberLines(node.data || {}, sectionRole, lines, oldRows.length ? oldRows : undefined, perMember);
  }
  const currentIds = new Set(elements.map((element) => element.id));
  const removedMembers = new Map<string, number[]>();
  for (const element of previous.values() as Iterable<SceneElement>) {
    const data = element.customData?.autoflow;
    if (data?.role !== "member" || data.memberFormat !== "semantic-entry" || currentIds.has(element.id)) continue;
    const stillPresent = elements.some((current) => current.customData?.autoflow?.semanticId === data.semanticId
      && current.customData.autoflow.role === "member" && current.customData.autoflow.sectionRole === data.sectionRole
      && current.customData.autoflow.memberIndex === data.memberIndex);
    if (stillPresent || !data.sectionRole || data.memberIndex === undefined) continue;
    const key = `${data.semanticId}::${data.sectionRole}`;
    removedMembers.set(key, [...removedMembers.get(key) || [], data.memberIndex]);
  }
  for (const [key, indexes] of removedMembers) {
    const [semanticId, sectionRole] = key.split("::");
    const node = nodes.get(semanticId);
    if (node) node.data = removeMemberEntries(node.data || {}, sectionRole, indexes);
  }
}

function syncEdgeEndpoints(
  document: DiagramDocument,
  elements: SceneElement[],
  previous: Map<string, Record<string, unknown>>,
  semanticByElementId: Map<string, string>,
) {
  const edges = new Map(document.semantic.edges.map((edge) => [edge.id, edge]));
  const connectable = new Set([...document.semantic.nodes, ...document.semantic.containers].map((node) => node.id));
  for (const element of elements) {
    if (element.customData?.autoflow?.role !== "edge") continue;
    const edge = edges.get(element.customData.autoflow.semanticId);
    if (!edge) continue;
    for (const end of ["start", "end"] as const) {
      const id = boundElementId(element, end);
      if (!id || id === boundElementId(previous.get(element.id!) || {}, end)) continue;
      const semanticId = semanticByElementId.get(id);
      if (!semanticId || !connectable.has(semanticId)) continue;
      if (end === "start" && edge.sourceId !== semanticId) { edge.sourceId = semanticId; delete edge.sourcePortId; }
      else if (end === "end" && edge.targetId !== semanticId) { edge.targetId = semanticId; delete edge.targetPortId; }
    }
  }
}

function syncGeometryLocks(
  document: DiagramDocument,
  elements: SceneElement[],
  previous: Map<string, Record<string, unknown>>,
) {
  const locks = new Map(document.constraints.locks.map((lock) => [lock.elementId, lock]));
  for (const element of elements) {
    const data = element.customData?.autoflow;
    if (!data) continue;
    const item = data.role === "node-title" && !elements.some(other =>
      other.customData?.autoflow?.semanticId === data.semanticId && other.customData.autoflow.role === "node");
    if (data.role !== "node" && data.role !== "container" && !item) continue;
    const old = previous.get(element.id!);
    if (!old) continue;
    const moved = old.x !== element.x || old.y !== element.y;
    const resized = !item && (old.width !== element.width || old.height !== element.height);
    if (!moved && !resized) continue;
    locks.set(data.semanticId, {
      ...locks.get(data.semanticId), elementId: data.semanticId,
      ...(moved ? { position: true } : {}),
      ...(resized ? { size: true } : {}),
    });
  }
  document.constraints.locks = [...locks.values()];
}

function reconcileCanvasMembership(document: DiagramDocument) {
  const canvas = document.intent.canvas;
  if (!canvas) return;
  const regions = canvas.regions.map(region => ({ ...region, itemIds: region.itemIds.filter(id =>
    !document.semantic.edges.some(edge => (edge.sourceId === id || edge.targetId === id)
      && !(edge.kind === "hierarchy" && edge.sourceId === region.sourceId && edge.targetId === id))) }))
    .filter(region => region.itemIds.length);
  if (regions.length) document.intent.canvas = { ...canvas, regions };
  else delete document.intent.canvas;
}

function withRevision(element: SceneElement, revision: number): SceneElement {
  const data = element.customData?.autoflow;
  if (!data) return element;
  return { ...element, customData: { ...element.customData, autoflow: { ...data, semanticRevision: revision } } };
}

function boundElementId(element: SceneElement, end: "start" | "end"): string | undefined {
  const direct = element[end] as { id?: unknown } | undefined;
  const binding = element[`${end}Binding`] as { elementId?: unknown } | undefined;
  const value = binding?.elementId || direct?.id;
  return typeof value === "string" ? value : undefined;
}

function metadata(semanticId: string, role: "node" | "edge", revision: number): AutoFlowElementData {
  return { semanticId, role, schemaVersion: 2, semanticRevision: revision };
}

function uniqueUserId(elementId: string, existing: Set<string>): string {
  const base = `user_${elementId}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 110);
  let candidate = base || "user_element";
  let suffix = 1;
  while (existing.has(candidate)) candidate = `${base}_${suffix++}`;
  existing.add(candidate);
  return candidate;
}

function isShape(type: string | undefined): boolean {
  return type === "rectangle" || type === "ellipse" || type === "diamond";
}

function isEdge(type: string | undefined): boolean {
  return type === "arrow" || type === "line";
}
