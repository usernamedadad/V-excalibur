import type { DiagramDetailLevel, DiagramDocument } from "../ir/types";
import type { ProjectRecord } from "../../shared/types";

export function generationDetail(project?: ProjectRecord | null, fallback: DiagramDetailLevel = "standard"): DiagramDetailLevel {
  return project?.generationDetailLevel ?? project?.diagramDocument?.intent.detailLevel ?? fallback;
}

/** A normal modification/regeneration must not silently rename an existing diagram. */
export function preserveDiagramTitle(document: DiagramDocument, current?: DiagramDocument): DiagramDocument {
  return current?.semantic.nodes.length && current.intent.title.trim()
    ? { ...document, intent: { ...document.intent, title: current.intent.title } } : document;
}
