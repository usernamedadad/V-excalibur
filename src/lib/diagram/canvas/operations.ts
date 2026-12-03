import { diagramPluginRegistry } from "../plugins/registry";
import { cloneDiagramDocument } from "../ir/clone";
import { parseDiagramDocument } from "../ir/schema";
import type { DiagramDetailLevel, DiagramDocument, DiagramKind, ElementLock } from "../ir/types";
import { evaluateLayoutGraph } from "../quality/repair";
import type { QualityReport } from "../quality/types";
import { layoutGraphFromExcalidrawProjection } from "../renderers/excalidraw/projectionLayout";

export type DiagramLockKind = "position" | "route";

export function selectedSemanticIds(
  elements: Record<string, unknown>[],
  selectedElementIds: Record<string, boolean>,
): string[] {
  const ids = new Set<string>();
  for (const element of elements) {
    if (!selectedElementIds[String(element.id || "")]) continue;
    const data = element.customData as { autoflow?: { semanticId?: unknown } } | undefined;
    if (typeof data?.autoflow?.semanticId === "string") ids.add(data.autoflow.semanticId);
  }
  return [...ids].sort();
}

export function setDiagramLocks(
  source: DiagramDocument,
  elementIds: string[],
  kind: DiagramLockKind,
  locked: boolean,
  now = new Date().toISOString(),
): DiagramDocument {
  const document = cloneDiagramDocument(source);
  const locks = new Map(document.constraints.locks.map((lock) => [lock.elementId, lock]));
  for (const elementId of elementIds) {
    const current = locks.get(elementId) || { elementId };
    const next: ElementLock = { ...current, [kind]: locked || undefined };
    if (!next.position && !next.size && !next.style && !next.route) locks.delete(elementId);
    else locks.set(elementId, next);
  }
  document.constraints.locks = [...locks.values()];
  document.updatedAt = now;
  return parseDiagramDocument(document);
}

export function withUnaffectedDiagramLocks(
  source: DiagramDocument,
  affectedIds: string[],
): DiagramDocument {
  const affected = new Set(affectedIds);
  const locks = new Map(source.constraints.locks.map((lock) => [lock.elementId, lock]));
  for (const element of [...source.semantic.nodes, ...source.semantic.containers]) {
    if (!affected.has(element.id)) locks.set(element.id, {
      ...locks.get(element.id), elementId: element.id, position: true,
    });
  }
  for (const edge of source.semantic.edges) {
    if (!affected.has(edge.id)) locks.set(edge.id, {
      ...locks.get(edge.id), elementId: edge.id, route: true,
    });
  }
  return { ...source, constraints: { ...source.constraints, locks: [...locks.values()] } };
}

export function updateDiagramPresentation(
  source: DiagramDocument,
  changes: { kind?: DiagramKind; detailLevel?: DiagramDetailLevel },
  now = new Date().toISOString(),
): DiagramDocument {
  const document = cloneDiagramDocument(source);
  if (changes.kind) {
    document.kind = changes.kind;
    document.intent.kind = changes.kind;
    document.intent.userSelectedKind = true;
    const plugin = diagramPluginRegistry.get(changes.kind);
    document.semantic = plugin.normalize(document.semantic);
    document.diagnostics = mergeDiagnostics(document.diagnostics, plugin.validate(document.semantic));
  }
  if (changes.detailLevel) document.intent.detailLevel = changes.detailLevel;
  document.revision += 1;
  document.updatedAt = now;
  return parseDiagramDocument(document);
}

export function evaluateExcalidrawDocument(
  document: DiagramDocument,
  elements?: Record<string, unknown>[],
): QualityReport {
  return evaluateLayoutGraph(layoutGraphFromExcalidrawProjection(document, elements));
}

function mergeDiagnostics<T extends { code: string; elementIds?: string[] }>(current: T[], next: T[]): T[] {
  const result = new Map(current.map((item) => [`${item.code}:${(item.elementIds || []).join(",")}`, item]));
  for (const item of next) result.set(`${item.code}:${(item.elementIds || []).join(",")}`, item);
  return [...result.values()];
}
