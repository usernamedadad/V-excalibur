import type { ProjectRecord } from "@/lib/shared/types";
import { createDiagramDocument } from "./factory";
import { reserveSemanticId } from "./ids";
import { safeParseDiagramDocument } from "./schema";
import type { DiagramDocument, DiagramKind, ProjectMigrationState } from "./types";

interface MigrationResult {
  status: ProjectMigrationState["status"];
  document?: DiagramDocument;
  migration: ProjectMigrationState;
}

const NODE_TYPES = new Set(["rectangle", "ellipse", "diamond", "text", "image"]);
const EDGE_TYPES = new Set(["arrow", "line"]);

export function migrateLegacyProject(project: ProjectRecord, now = new Date().toISOString()): MigrationResult {
  if (project.diagramDocument) {
    const parsed = safeParseDiagramDocument(project.diagramDocument);
    if (parsed.success) {
      return {
        status: "not-needed",
        document: parsed.data as DiagramDocument,
        migration: { sourceSchema: "diagram-ir-v2", status: "not-needed" },
      };
    }
    return readOnly("diagram-ir-v2", `Diagram IR v2 无法校验：${parsed.error.issues[0]?.message || "未知错误"}`);
  }

  const elements = project.excalidrawData?.elements?.length
    ? project.excalidrawData.elements
    : project.skeletonElements ?? [];
  const sourceSchema = project.excalidrawData?.elements?.length
    ? "legacy-excalidraw"
    : project.skeletonElements?.length
      ? "legacy-skeleton"
      : project.mermaidCode
        ? "legacy-mermaid"
        : "legacy-excalidraw";

  try {
    const kind = detectMermaidKind(project.mermaidCode || "");
    const document = createDiagramDocument({
      id: `diagram_${project.id}`,
      title: project.name,
      kind,
      direction: project.direction,
      now,
    });
    document.provenance.push({
      id: reserveSemanticId(undefined, new Set(), "source"),
      type: "migration",
      name: sourceSchema,
      sourceId: project.id,
      accessedAt: now,
    });
    if (elements.length > 0) migrateElements(elements, document);
    if (project.excalidrawData) {
      document.projections.excalidraw = {
        semanticRevision: document.revision,
        updatedAt: now,
        elements: project.excalidrawData.elements ?? [],
        appState: project.excalidrawData.appState,
        files: project.excalidrawData.files,
      };
    }
    if (project.mermaidCode) {
      document.projections.mermaid = {
        semanticRevision: document.revision,
        updatedAt: now,
        code: project.mermaidCode,
        lossy: elements.length === 0,
        omittedFeatures: elements.length === 0 ? ["尚未解析旧 Mermaid 语义"] : undefined,
      };
    }
    const parsed = safeParseDiagramDocument(document);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || "迁移结果无效");
    return {
      status: "migrated",
      document,
      migration: { sourceSchema, status: "migrated", migratedAt: now },
    };
  } catch (error) {
    return readOnly(sourceSchema, error instanceof Error ? error.message : "旧项目迁移失败");
  }
}

export function withMigratedDiagram(project: ProjectRecord, now?: string): ProjectRecord {
  const result = migrateLegacyProject(project, now);
  if (!result.document) return { ...project, migration: result.migration };
  return {
    ...project,
    diagramDocument: result.document,
    activeProjection: project.lastMode === "drawio" ? undefined : project.lastMode,
    migration: result.migration,
  };
}

function migrateElements(elements: Record<string, unknown>[], document: DiagramDocument) {
  const usedIds = new Set<string>();
  const elementToSemanticId = new Map<string, string>();
  const textByContainer = new Map<string, string>();
  for (const element of elements) {
    if (element.type === "text" && typeof element.containerId === "string" && typeof element.text === "string") {
      textByContainer.set(element.containerId, element.text);
    }
  }

  for (const element of elements) {
    if (!NODE_TYPES.has(String(element.type))) continue;
    if (element.type === "text" && typeof element.containerId === "string") continue;
    const originalId = typeof element.id === "string" ? element.id : undefined;
    const semanticId = reserveSemanticId(readAutoflowId(element) || originalId, usedIds, "node");
    if (originalId) elementToSemanticId.set(originalId, semanticId);
    document.semantic.nodes.push({
      id: semanticId,
      kind: legacyNodeKind(String(element.type)),
      label: readLabel(element, textByContainer),
      data: { legacyElementId: originalId, legacyType: element.type },
    });
  }

  for (const element of elements) {
    if (!EDGE_TYPES.has(String(element.type))) continue;
    const originalId = typeof element.id === "string" ? element.id : undefined;
    const sourceElementId = readEndpointId(element, "start");
    const targetElementId = readEndpointId(element, "end");
    const sourceId = sourceElementId ? elementToSemanticId.get(sourceElementId) : undefined;
    const targetId = targetElementId ? elementToSemanticId.get(targetElementId) : undefined;
    if (!sourceId || !targetId) {
      document.diagnostics.push({
        code: "migration-unbound-edge",
        severity: "warning",
        message: `旧连线 ${originalId || "未知"} 缺少可识别端点，已保留在画布投影中`,
        elementIds: originalId ? [originalId] : undefined,
      });
      continue;
    }
    document.semantic.edges.push({
      id: reserveSemanticId(readAutoflowId(element) || originalId, usedIds, "edge"),
      kind: "legacy-connection",
      sourceId,
      targetId,
      label: readLabel(element, textByContainer) || undefined,
      directed: element.type === "arrow",
      data: { legacyElementId: originalId },
    });
  }
}

function readAutoflowId(element: Record<string, unknown>): string | undefined {
  const customData = element.customData as { autoflow?: { semanticId?: unknown } } | undefined;
  return typeof customData?.autoflow?.semanticId === "string" ? customData.autoflow.semanticId : undefined;
}

function readEndpointId(element: Record<string, unknown>, end: "start" | "end"): string | undefined {
  const direct = element[end] as { id?: unknown } | undefined;
  if (typeof direct?.id === "string") return direct.id;
  const binding = element[`${end}Binding`] as { elementId?: unknown } | undefined;
  return typeof binding?.elementId === "string" ? binding.elementId : undefined;
}

function readLabel(element: Record<string, unknown>, textByContainer: Map<string, string>): string {
  const label = element.label as { text?: unknown } | undefined;
  if (typeof label?.text === "string") return label.text;
  if (typeof element.text === "string") return element.text;
  if (typeof element.id === "string") return textByContainer.get(element.id) || "";
  return "";
}

function legacyNodeKind(type: string): string {
  if (type === "diamond") return "decision";
  if (type === "ellipse") return "event";
  if (type === "image") return "image";
  return type === "text" ? "label" : "generic";
}

function detectMermaidKind(code: string): DiagramKind {
  const value = code.trim();
  if (/^sequenceDiagram\b/i.test(value)) return "sequence";
  if (/^classDiagram\b/i.test(value)) return "class";
  if (/^erDiagram\b/i.test(value)) return "er";
  if (/^stateDiagram/i.test(value)) return "state";
  if (/^mindmap\b/i.test(value)) return "mindmap";
  if (/^(graph|flowchart)\b/i.test(value)) return "flowchart";
  return "generic";
}

function readOnly(sourceSchema: ProjectMigrationState["sourceSchema"], error: string): MigrationResult {
  return { status: "read-only", migration: { sourceSchema, status: "read-only", error } };
}
