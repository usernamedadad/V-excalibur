import { createSemanticId } from "./ids";
import type {
  DiagramDetailLevel,
  DiagramDirection,
  DiagramDocument,
  DiagramKind,
  SemanticEdge,
  SemanticNode,
} from "./types";

interface CreateDocumentOptions {
  id?: string;
  title?: string;
  kind?: DiagramKind;
  direction?: DiagramDirection;
  detailLevel?: DiagramDetailLevel;
  userSelectedKind?: boolean;
  now?: string;
}

export function createDiagramDocument(options: CreateDocumentOptions = {}): DiagramDocument {
  const now = options.now ?? new Date().toISOString();
  const kind = options.kind ?? "generic";
  const direction = options.direction ?? "TD";
  return {
    schemaVersion: 2,
    id: options.id ?? createSemanticId("diagram"),
    revision: 0,
    kind,
    supportLevel: "experimental",
    intent: {
      title: options.title ?? "",
      kind,
      direction,
      detailLevel: options.detailLevel ?? "standard",
      confidence: options.userSelectedKind ? 1 : 0,
      userSelectedKind: options.userSelectedKind ?? false,
    },
    semantic: { nodes: [], containers: [], edges: [] },
    constraints: {
      direction,
      horizontalGap: 80,
      verticalGap: 80,
      containerPadding: 40,
      locks: [],
    },
    projections: {},
    provenance: [],
    diagnostics: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function createSemanticNode(label: string, kind = "generic"): SemanticNode {
  return { id: createSemanticId("node"), kind, label };
}

export function createSemanticEdge(sourceId: string, targetId: string, kind = "association"): SemanticEdge {
  return { id: createSemanticId("edge"), kind, sourceId, targetId, directed: true };
}

export function nextDiagramRevision(document: DiagramDocument, now = new Date().toISOString()): DiagramDocument {
  return { ...document, revision: document.revision + 1, updatedAt: now };
}
