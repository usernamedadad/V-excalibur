import { diagramPluginRegistry } from "../plugins/registry";
import { ZodError } from "zod";
import { cloneDiagramDocument } from "./clone";
import { findAffectedSubgraph } from "./affectedSubgraph";
import { parseDiagramDiff, type DiagramSemanticDiff, type DiagramSemanticOperation } from "./diff";
import { parseDiagramDocument } from "./schema";
import type { DiagramDiagnostic, DiagramDocument } from "./types";
import { intentAfterNodeDeletion } from "../composition/reconcileIntent";

export interface ApplyDiagramDiffResult {
  document: DiagramDocument;
  affectedIds: string[];
  diagnostics: DiagramDiagnostic[];
}

export class DiagramDiffApplyError extends Error {
  constructor(message: string, readonly details: string[] = []) {
    super(message);
    this.name = "DiagramDiffApplyError";
  }
}

export function applyDiagramDiff(
  source: DiagramDocument,
  input: DiagramSemanticDiff | unknown,
  now = new Date().toISOString(),
): ApplyDiagramDiffResult {
  const diff = parseDiagramDiff(input);
  const document = cloneDiagramDocument(source);
  for (const operation of diff.operations) applyOperation(document, operation);
  document.intent = intentAfterNodeDeletion(document.intent, document.semantic.nodes);
  const plugin = diagramPluginRegistry.get(document.kind);
  document.semantic = plugin.normalize(document.semantic);
  const diagnostics = plugin.validate(document.semantic);
  const errors = diagnostics.filter((item) => item.severity === "error");
  if (errors.length) throw new DiagramDiffApplyError("语义修改违反图表结构约束", errors.map((item) => item.message));
  document.revision += 1;
  document.updatedAt = now;
  document.diagnostics = mergeDiagnostics(document.diagnostics, diagnostics);
  let parsed: DiagramDocument;
  try {
    parsed = parseDiagramDocument(document);
  } catch (error) {
    const details = error instanceof ZodError ? error.issues.map((issue) => issue.message) : [];
    throw new DiagramDiffApplyError("语义修改包含无效引用或容器结构", details);
  }
  return {
    document: parsed,
    affectedIds: findAffectedSubgraph(source, parsed, diff.operations),
    diagnostics,
  };
}

function applyOperation(document: DiagramDocument, operation: DiagramSemanticOperation) {
  switch (operation.op) {
    case "add-node": ensureNewId(document, operation.node.id); document.semantic.nodes.push(operation.node); break;
    case "update-node": updateNode(document, operation.id, operation.changes); break;
    case "remove-node": removeNode(document, operation.id); break;
    case "add-container": ensureNewId(document, operation.container.id); document.semantic.containers.push(operation.container); break;
    case "update-container": updateContainer(document, operation.id, operation.changes); break;
    case "remove-container": removeContainer(document, operation.id, operation.childStrategy); break;
    case "add-edge": ensureNewId(document, operation.edge.id); document.semantic.edges.push(operation.edge); break;
    case "update-edge": updateById(document.semantic.edges, operation.id, operation.changes, "关系"); break;
    case "remove-edge": ensureUnlocked(document, operation.id); removeById(document.semantic.edges, operation.id, "关系"); break;
    case "set-order": setOrder(document, operation.ids); break;
  }
}

function updateNode(
  document: DiagramDocument,
  id: string,
  changes: Omit<Partial<DiagramDocument["semantic"]["nodes"][number]>, "parentId"> & { parentId?: string | null },
) {
  const normalized = { ...changes, parentId: changes.parentId === null ? undefined : changes.parentId };
  updateById(document.semantic.nodes, id, normalized, "节点");
}

function removeNode(document: DiagramDocument, id: string) {
  ensureUnlocked(document, id);
  removeById(document.semantic.nodes, id, "节点");
  document.semantic.edges = document.semantic.edges.filter((edge) => edge.sourceId !== id && edge.targetId !== id);
}

function updateContainer(
  document: DiagramDocument,
  id: string,
  changes: Omit<Partial<DiagramDocument["semantic"]["containers"][number]>, "parentId"> & { parentId?: string | null },
) {
  const normalized = { ...changes, parentId: changes.parentId === null ? undefined : changes.parentId };
  updateById(document.semantic.containers, id, normalized, "容器");
}

function removeContainer(document: DiagramDocument, id: string, strategy: "reparent" | "remove-descendants") {
  ensureUnlocked(document, id);
  const container = document.semantic.containers.find((item) => item.id === id);
  if (!container) throw new DiagramDiffApplyError(`容器不存在：${id}`);
  const descendants = descendantIds(document, id);
  if (strategy === "remove-descendants") {
    for (const descendantId of descendants) ensureUnlocked(document, descendantId);
    document.semantic.nodes = document.semantic.nodes.filter((node) => !descendants.has(node.id));
    document.semantic.containers = document.semantic.containers.filter((item) => item.id !== id && !descendants.has(item.id));
    document.semantic.edges = document.semantic.edges.filter((edge) =>
      !descendants.has(edge.sourceId) && !descendants.has(edge.targetId));
    return;
  }
  document.semantic.nodes = document.semantic.nodes.map((node) =>
    node.parentId === id ? { ...node, parentId: container.parentId } : node);
  document.semantic.containers = document.semantic.containers
    .filter((item) => item.id !== id)
    .map((item) => item.parentId === id ? { ...item, parentId: container.parentId } : item);
  document.semantic.edges = document.semantic.edges.filter((edge) => edge.sourceId !== id && edge.targetId !== id);
}

function setOrder(document: DiagramDocument, ids: string[]) {
  const known = new Set([
    ...document.semantic.nodes.map((item) => item.id),
    ...document.semantic.containers.map((item) => item.id),
  ]);
  if (new Set(ids).size !== ids.length || ids.some((id) => !known.has(id))) {
    throw new DiagramDiffApplyError("排序列表包含重复或不存在的元素");
  }
  document.constraints.order = [...ids];
}

function descendantIds(document: DiagramDocument, rootId: string): Set<string> {
  const result = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const element of [...document.semantic.containers, ...document.semantic.nodes]) {
      if (element.parentId !== rootId && !result.has(element.parentId || "")) continue;
      if (result.has(element.id)) continue;
      result.add(element.id);
      changed = true;
    }
  }
  return result;
}

function updateById<T extends { id: string }>(items: T[], id: string, changes: Partial<T>, label: string) {
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) throw new DiagramDiffApplyError(`${label}不存在：${id}`);
  items[index] = { ...items[index], ...changes, id };
}

function removeById<T extends { id: string }>(items: T[], id: string, label: string) {
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) throw new DiagramDiffApplyError(`${label}不存在：${id}`);
  items.splice(index, 1);
}

function ensureNewId(document: DiagramDocument, id: string) {
  const ids = new Set([
    ...document.semantic.nodes.map((item) => item.id),
    ...document.semantic.containers.map((item) => item.id),
    ...document.semantic.edges.map((item) => item.id),
  ]);
  if (ids.has(id)) throw new DiagramDiffApplyError(`语义 ID 已存在：${id}`);
}

function ensureUnlocked(document: DiagramDocument, id: string) {
  if (document.constraints.locks.some((lock) => lock.elementId === id)) {
    throw new DiagramDiffApplyError(`锁定元素不能由 AI 删除：${id}`);
  }
}

function mergeDiagnostics(current: DiagramDiagnostic[], next: DiagramDiagnostic[]): DiagramDiagnostic[] {
  const values = new Map(current.map((item) => [`${item.code}:${(item.elementIds || []).join(",")}`, item]));
  for (const item of next) values.set(`${item.code}:${(item.elementIds || []).join(",")}`, item);
  return [...values.values()];
}
