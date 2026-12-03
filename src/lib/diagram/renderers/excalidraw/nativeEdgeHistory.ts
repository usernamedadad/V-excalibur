import type { DiagramDocument, SemanticEdge } from "../../ir/types";
import type { AutoFlowElementData } from "./types";

type Element = Record<string, unknown> & { customData?: { autoflow?: AutoFlowElementData } };

/** Session-owned records, never reconstructed from arbitrary scene metadata. */
export class NativeEdgeHistory {
  private latest?: DiagramDocument;
  private edges = new Map<string, SemanticEdge>();

  remember(source: DiagramDocument): void {
    // Generation, AI editing or custom history replaces the document. A native
    // restoration must not resurrect relations removed by that replacement.
    if (this.latest && this.latest !== source) this.edges.clear();
    const byId = new Map(source.semantic.edges.map(edge => [edge.id, edge]));
    for (const element of source.projections.excalidraw?.elements as Element[] || []) {
      const data = element.customData?.autoflow;
      const edge = data?.role === "edge" ? byId.get(data.semanticId) : undefined;
      if (edge && !element.isDeleted && ["arrow", "line"].includes(String(element.type))) {
        this.edges.set(String(element.id), structuredClone(edge));
      }
    }
  }

  restore(document: DiagramDocument, elements: Element[]): void {
    const present = new Set(document.semantic.edges.map(edge => edge.id));
    const endpoints = new Set([...document.semantic.nodes, ...document.semantic.containers].map(item => item.id));
    for (const element of elements) {
      const data = element.customData?.autoflow;
      const edge = this.edges.get(String(element.id));
      if (!edge || data?.role !== "edge" || data.semanticId !== edge.id || present.has(edge.id)) continue;
      if (!["arrow", "line"].includes(String(element.type)) || element.isDeleted) continue;
      if (!endpoints.has(edge.sourceId) || !endpoints.has(edge.targetId)) continue;
      document.semantic.edges.push(structuredClone(edge));
      present.add(edge.id);
    }
  }

  commit(document: DiagramDocument): void {
    this.latest = document;
  }
}
