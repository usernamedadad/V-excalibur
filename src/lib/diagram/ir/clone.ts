import type { DiagramDocument } from "./types";

export function cloneDiagramDocument(document: DiagramDocument): DiagramDocument {
  if (typeof structuredClone === "function") return structuredClone(document);
  return JSON.parse(JSON.stringify(document)) as DiagramDocument;
}
