import { describe, expect, it } from "vitest";
import { batch5LongtailCases } from "./batch5LongtailCases";
import { compileDiagramLayout } from "../layout/compileLayout";
import { diagramPluginRegistry } from "../plugins/registry";
import { renderExcalidrawProjection } from "../renderers/excalidraw/render";
import { syncExcalidrawScene } from "../renderers/excalidraw/sync";
import { parseDiagramDocument } from "../ir/schema";
import { sceneFromDiagram } from "../../scene/fromDiagram";
import { assertSceneDocument } from "../../scene/validate";

describe("existing long-tail plugins: finite quality and editable roundtrips", () => {
  it.each(batch5LongtailCases)("$id retains semantics across native edits and files", async ({ document, editNodeId }) => {
    parseDiagramDocument(document);
    const plugin = diagramPluginRegistry.get(document.kind);
    expect(plugin.kind).toBe(document.kind);
    expect(plugin.validate(document.semantic).filter(d => d.severity === "error")).toEqual([]);
    const compiled = await compileDiagramLayout(document, { preferWorker: false });
    expect(compiled.report.passed, JSON.stringify(compiled.report)).toBe(true);
    assertSceneDocument(sceneFromDiagram(document, compiled.graph));
    const source = { ...document, projections: {
      excalidraw: renderExcalidrawProjection(document, compiled.graph, document.updatedAt),
    } };
    expect(syncExcalidrawScene(source, source.projections.excalidraw.elements).semantic).toEqual(document.semantic);
    const edited = structuredClone(source.projections.excalidraw.elements);
    const title = edited.find(e => e.id === `af-${editNodeId}-node-title`)!;
    expect(title).toBeDefined();
    title.text = `${document.semantic.nodes.find(n => n.id === editNodeId)!.label} QA`;
    const saved = parseDiagramDocument(JSON.parse(JSON.stringify(syncExcalidrawScene(source, edited))));
    expect(saved.semantic.nodes.find(n => n.id === editNodeId)!.label).toBe(title.text);
    expect(saved.semantic.edges).toEqual(document.semantic.edges);
    expect(saved.semantic.containers).toEqual(document.semantic.containers);
    expect(parseDiagramDocument(JSON.parse(JSON.stringify(saved))).semantic).toEqual(saved.semantic);
  });
});
