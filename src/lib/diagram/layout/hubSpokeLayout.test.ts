import { describe, expect, it } from "vitest";
import captured from "../fixtures/core-whiteboard.json";
import { createDiagramDocument } from "../ir/factory";
import { parseDiagramDocument } from "../ir/schema";
import { renderExcalidrawProjection } from "../renderers/excalidraw/render";
import { syncExcalidrawScene } from "../renderers/excalidraw/sync";
import { compileDiagramLayout } from "./compileLayout";
import { canLayoutHubSpoke } from "./hubSpokeLayout";
import { buildLayoutGraph } from "./buildLayoutGraph";
import { applyDiagramDiff } from "../ir/applyDiff";
import { describeRootedTree } from "./treeLayout";

export function branchExample(counts: number[], deep = false) {
  const document = createDiagramDocument({ id: `branch-${counts.join("-")}-${deep}`, kind: "mindmap", direction: "TD" });
  document.intent.composition = { family: "hub-spoke", source: "user", anchorId: "root" };
  document.semantic.nodes = [{ id: "root", kind: "topic", label: "Research questions / 研究主题" }];
  const connect = (sourceId: string, targetId: string) => document.semantic.edges.push({
    id: `${sourceId}_${targetId}`, kind: "hierarchy", sourceId, targetId, directed: true });
  for (const [index, count] of counts.entries()) {
    const branch = `branch${index}`;
    document.semantic.nodes.push({ id: branch, kind: "category", label: `Category ${index + 1}` });
    connect("root", branch);
    for (let item = 0; item < count; item++) {
      const id = `${branch}_${item}`;
      document.semantic.nodes.push({ id, kind: "point", label: item === 0
        ? "An intentionally longer research question that needs readable wrapping" : `Question ${item + 1}` });
      connect(branch, id);
      if (!deep || item !== 0) continue;
      document.semantic.nodes.push({ id: `${id}_child`, kind: "point", label: "Follow-up question" });
      connect(id, `${id}_child`);
    }
  }
  return document;
}

describe("controlled central composition candidate", () => {
  it.each([[1, 1], [1, 3, 2], [4, 1, 2, 3, 1]])("retains all relations across unequal branch counts %j", async (...counts) => {
    const document = branchExample(counts);
    const original = structuredClone(document);
    const result = await compileDiagramLayout(document, { preferWorker: false, compositionLayout: true });
    const repeated = await compileDiagramLayout(document, { preferWorker: false, compositionLayout: true });
    expect(result.graph.metadata.engineVersion).toBe("hub-spoke-1");
    expect(result.graph.nodes).toEqual(repeated.graph.nodes);
    expect(result.graph.edges).toEqual(repeated.graph.edges);
    expect(document).toEqual(original);
    expect(result.graph.nodes.map(node => node.id)).toEqual(document.semantic.nodes.map(node => node.id));
    expect(result.graph.edges.map(edge => edge.id)).toEqual(document.semantic.edges.map(edge => edge.id));
    const hierarchy = describeRootedTree(result.graph.nodes, result.graph.edges)!;
    expect(result.graph.nodes.every(node => node.rank === hierarchy.depth.get(node.id))).toBe(true);
    expect(result.report.metrics).toMatchObject({ nodeOverlapCount: 0, edgeThroughNodeCount: 0,
      invalidEndpointCount: 0, textOverflowCount: 0, edgeCrossingCount: 0, labelCollisionCount: 0 });
  });

  it("replays the actual saved whiteboard without deleting labels or relations", async () => {
    const document = parseDiagramDocument(captured.document);
    document.intent.composition = { family: "hub-spoke", source: "user", anchorId: "ai_assistant" };
    const before = await compileDiagramLayout(document, { preferWorker: false });
    const after = await compileDiagramLayout(document, { preferWorker: false, compositionLayout: true });
    console.info("captured-whiteboard", JSON.stringify({ before: before.report, after: after.report }));
    expect(before.graph.metadata.engineVersion).toBe("tidy-tree-1");
    expect(after.graph.metadata.engineVersion).toBe("hub-spoke-1");
    expect(after.graph.edges.map(edge => [edge.id, edge.label])).toEqual(before.graph.edges.map(edge => [edge.id, edge.label]));
    const root = after.graph.nodes.find(node => node.id === "ai_assistant")!;
    expect(after.graph.nodes.some(node => node.x + node.width < root.x)).toBe(true);
    expect(after.graph.nodes.some(node => node.x > root.x + root.width)).toBe(true);
  });

  it("preserves composition and semantics through native editing and export", async () => {
    const document = branchExample([2, 3, 1, 2], true);
    const result = await compileDiagramLayout(document, { preferWorker: false, compositionLayout: true });
    const projection = renderExcalidrawProjection(document, result.graph);
    expect(projection.elements.filter(element => element.type === "arrow")
      .every(element => (element.customData as { autoflow: { routeMode?: string } }).autoflow.routeMode === "compiled-tree"))
      .toBe(true);
    const edited = structuredClone(projection.elements);
    edited.find(element => element.id === "af-root-node-title")!.text = "Edited research";
    const saved = syncExcalidrawScene({ ...document, projections: { excalidraw: projection } }, edited);
    expect(saved.intent.composition).toEqual(document.intent.composition);
    expect(saved.semantic.edges).toEqual(document.semantic.edges);
    expect(saved.semantic.nodes.find(node => node.id === "root")!.label).toBe("Edited research");
    const reopened = parseDiagramDocument(JSON.parse(JSON.stringify(saved)));
    expect(reopened.intent.composition).toEqual(document.intent.composition);
  });

  it("allows center deletion through native editing, Draw.io import/merge and AI diff", async () => {
    const document = branchExample([1, 1]);
    const result = await compileDiagramLayout(document, { preferWorker: false, compositionLayout: true });
    document.projections.excalidraw = renderExcalidrawProjection(document, result.graph);
    const retained = document.projections.excalidraw.elements.filter(element => element.id !== "af-root-shape");
    const edited = syncExcalidrawScene(document, retained);
    expect(edited.intent.composition).toEqual({ family: "hub-spoke", source: "user" });
    expect(document.intent.composition?.anchorId).toBe("root");
    const removed = applyDiagramDiff(document, { operations: [{ op: "remove-node", id: "root" }] }).document;
    expect(removed.intent.composition?.anchorId).toBeUndefined();
    expect(document.intent.composition?.anchorId).toBe("root");
  });

  it("does not activate for legacy trees, a wrong anchor or other diagram types", () => {
    const document = branchExample([1, 2]);
    const graph = buildLayoutGraph(document);
    expect(canLayoutHubSpoke(graph)).toBe(false); // No composition applied yet.
    graph.metadata.composition = document.intent.composition;
    expect(canLayoutHubSpoke(graph)).toBe(true);
    graph.metadata.composition = { family: "hub-spoke", source: "user", anchorId: "branch0" };
    expect(canLayoutHubSpoke(graph)).toBe(false);
    graph.metadata.composition = document.intent.composition;
    graph.metadata.layoutStrategy = "organization";
    expect(canLayoutHubSpoke(graph)).toBe(false);
  });

  it.each(["position", "route"])("does not override a %s lock without a previous projection", async lock => {
    const document = branchExample([1, 1]);
    document.constraints.locks = [{ elementId: lock === "position" ? "root" : "root_branch0", [lock]: true }];
    const result = await compileDiagramLayout(document, { preferWorker: false, compositionLayout: true });
    expect(result.graph.metadata.engineVersion).not.toBe("hub-spoke-1");
  });
});
