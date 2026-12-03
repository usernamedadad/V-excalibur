import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { parseDiagramDocument } from "../ir/schema";
import { renderExcalidrawProjection } from "../renderers/excalidraw/render";
import { syncExcalidrawScene } from "../renderers/excalidraw/sync";
import { compileDiagramLayout } from "./compileLayout";

describe("overview structure and native roundtrip", () => {
  it.each(["flowchart", "class", "er", "sequence"] as const)(
    "keeps supporting structure, editable data and title for %s", async kind => {
      const document = createDiagramDocument({ id: `overview-${kind}`, kind, detailLevel: "overview",
        direction: "LR", title: "Explicit title", now: "2026-10-05T00:00:00.000Z" });
      const nodeKind = kind === "er" ? "entity" : kind === "class" ? "class"
        : kind === "sequence" ? "participant" : "task";
      document.semantic.nodes = ["input", "bridge", "output"].map(id => ({ id, kind: nodeKind, label: id,
        importance: id === "bridge" ? "supporting" : "primary", description: "Expanded prose",
        data: kind === "er" ? { fields: [{ name: "id", type: "UUID", primaryKey: true }] }
          : kind === "class" ? { attributes: [{ name: "id", type: "UUID" }], methods: [{ name: "read" }] } : undefined,
      }));
      const edgeKind = kind === "er" ? "one-to-many" : kind === "class" ? "association"
        : kind === "sequence" ? "call" : "control";
      document.semantic.edges = [0, 1].map(index => ({ id: `edge-${index}`, kind: edgeKind,
        sourceId: document.semantic.nodes[index].id, targetId: document.semantic.nodes[index + 1].id,
        directed: kind !== "er", data: kind === "er" ? { sourceCardinality: "1", targetCardinality: "0..*" }
          : kind === "sequence" ? { order: index + 1 } : undefined,
      }));
      // Model/persistence data is JSON, so normalize optional undefined fields before equality checks.
      const source = parseDiagramDocument(JSON.parse(JSON.stringify(document)));
      const snapshot = structuredClone(source);
      const result = await compileDiagramLayout(source, { preferWorker: false });
      expect(result.graph.nodes.map(node => node.id)).toEqual(source.semantic.nodes.map(node => node.id));
      expect(result.graph.edges.map(edge => edge.id)).toEqual(source.semantic.edges.map(edge => edge.id));
      expect(result.graph.edges.every(edge => edge.points.length >= 2)).toBe(true);
      expect(result.report.metrics.nodeOverlapCount).toBe(0);
      expect(result.report.metrics.edgeThroughNodeCount).toBe(0);
      expect(result.report.metrics.invalidEndpointCount).toBe(0);
      const native = renderExcalidrawProjection(source, result.graph);
      expect(syncExcalidrawScene({ ...source, projections: { excalidraw: native } }, native.elements).semantic)
        .toEqual(source.semantic);
      const reopened = parseDiagramDocument(JSON.parse(JSON.stringify({ ...source, projections: { excalidraw: native } })));
      expect(reopened.semantic).toEqual(source.semantic);
      expect(reopened.intent).toEqual(source.intent);
      expect(source).toEqual(snapshot);
    },
  );
});
