import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { parseDiagramDocument } from "../ir/schema";
import { intentAfterNodeDeletion } from "../composition/reconcileIntent";
import { compileDiagramLayoutCore } from "./compileLayoutCore";
import { calculateSemanticNodeSize, measureTextBlock, type ExcalidrawTextMeasurements } from "./textMetrics";
import { renderExcalidrawProjection } from "../renderers/excalidraw/render";
import { syncExcalidrawScene } from "../renderers/excalidraw/sync";
import type { ExcalidrawSkeletonElement } from "../renderers/excalidraw/types";
import { arrangeRelativeModules } from "./relativeModules";

function example() {
  const document = createDiagramDocument({ kind: "architecture", detailLevel: "overview", direction: "LR" });
  document.semantic.containers = ["main", "side", "data"].map(id => ({ id, kind: "module", label: id }));
  document.semantic.nodes = [
    { id: "component", kind: "service", label: "主要组件", parentId: "main", description: "必要职责说明" },
    { id: "peer", kind: "service", label: "另一个组件", parentId: "main" },
    { id: "note", kind: "topic", label: "区域条目", parentId: "main", description: "条目说明完整保留" },
    { id: "support", kind: "service", label: "支撑能力", parentId: "side" },
    { id: "store", kind: "database", label: "存储", parentId: "data" },
  ];
  document.semantic.edges = [{ id: "shared", kind: "dependency", sourceId: "main", targetId: "side", directed: true }];
  document.intent.canvas = { layout: "modules", regions: [{ sourceId: "main", itemIds: ["note"] }] };
  document.intent.moduleLayout = { arrangement: "flow", regions: [
    { sourceId: "main", direction: "LR", wrapAfter: 2 },
    { sourceId: "side", direction: "TD", placement: { relativeTo: "main", side: "right" } },
    { sourceId: "data", direction: "LR", placement: { relativeTo: "main", side: "below" } },
  ] };
  const measurements: ExcalidrawTextMeasurements = { nodes: {}, canvas: {} };
  for (const node of document.semantic.nodes) {
    measurements.nodes[node.id] = calculateSemanticNodeSize(node, undefined, { includeDescription: true });
    measurements.canvas[node.id] = { label: measureTextBlock(node.label, { fontSize: 20, lineHeight: 1.25 }),
      ...(node.description ? { description: measureTextBlock(node.description, { fontSize: 16, lineHeight: 1.25 }) } : {}) };
  }
  return { document, measurements };
}

describe("designed mixed module canvas", () => {
  it("supports left/above sides and never overrides locked layout positions", async () => {
    const { document, measurements } = example();
    document.intent.moduleLayout!.regions[1].placement!.side = "left";
    document.intent.moduleLayout!.regions[2].placement!.side = "above";
    const { graph } = await compileDiagramLayoutCore(document, { canvasPresentation: true, textMeasurements: measurements });
    const [main, side, data] = ["main", "side", "data"].map(id => graph.containers.find(c => c.id === id)!);
    expect(side.x + side.width).toBeLessThanOrEqual(main.x);
    expect(data.y + data.height).toBeLessThanOrEqual(main.y);
    const locked = structuredClone(graph);
    locked.nodes[0].positionLocked = true;
    expect(arrangeRelativeModules(locked)).toBeUndefined();
  });
  it("executes side/bottom placement, keeps complete prose and card/item source bindings", async () => {
    const { document, measurements } = example();
    parseDiagramDocument(document);
    const original = JSON.stringify(document.semantic);
    const { graph } = await compileDiagramLayoutCore(document, { canvasPresentation: true, textMeasurements: measurements });
    const [main, side, data] = ["main", "side", "data"].map(id => graph.containers.find(c => c.id === id)!);
    expect(side.x).toBeGreaterThanOrEqual(main.x + main.width);
    expect(data.y).toBeGreaterThanOrEqual(main.y + main.height);
    expect(graph.edges.map(edge => edge.id)).toEqual(["shared"]);
    expect(graph.nodes.find(node => node.id === "component")!.width).toBe(graph.nodes.find(node => node.id === "peer")!.width);
    document.projections.excalidraw = renderExcalidrawProjection(document, graph);
    const elements = document.projections.excalidraw.elements as ExcalidrawSkeletonElement[];
    expect(elements.some(e => e.id === "af-note-node-title")).toBe(true);
    expect(elements.some(e => e.id === "af-note-shape")).toBe(false);
    expect(elements.some(e => e.id === "af-component-node-description")).toBe(true);
    expect(elements.find(e => e.id === "af-component-shape")!.groupIds).toContain("af-main-group");
    expect(JSON.stringify(document.semantic)).toBe(original);
    const edited = structuredClone(elements);
    edited.find(e => e.id === "af-note-node-title")!.text = "修改条目";
    const synced = syncExcalidrawScene(document, edited);
    expect(synced.semantic.nodes.find(n => n.id === "note")!.label).toBe("修改条目");
    expect(synced.intent.canvas!.layout).toBe("modules");
    parseDiagramDocument(synced);
    delete document.intent.canvas;
    const cards = renderExcalidrawProjection(document, graph).elements as ExcalidrawSkeletonElement[];
    expect(cards.find(e => e.id === "af-component-shape")!.groupIds).toContain("af-main-group");
  });
  it("rejects dangling, cyclic and independently connected item designs", () => {
    const { document } = example();
    document.intent.moduleLayout!.regions[1].placement!.relativeTo = "missing";
    expect(() => parseDiagramDocument(document)).toThrow();
    document.intent.moduleLayout!.regions[1].placement!.relativeTo = "main";
    document.intent.moduleLayout!.regions[0].placement = { relativeTo: "side", side: "left" };
    expect(() => parseDiagramDocument(document)).toThrow();
    delete document.intent.moduleLayout!.regions[0].placement;
    document.semantic.edges.push({ id: "independent", kind: "call", sourceId: "note", targetId: "support", directed: true });
    expect(() => parseDiagramDocument(document)).toThrow();
  });
  it("drops only a deleted anchor hint and leaves surviving semantic content intact", () => {
    const { document } = example();
    const intent = intentAfterNodeDeletion(document.intent, document.semantic.nodes, document.semantic.containers.filter(c => c.id !== "main"));
    expect(intent.moduleLayout!.regions.map(region => region.sourceId)).toEqual(["side", "data"]);
    expect(intent.moduleLayout!.regions.every(region => !region.placement)).toBe(true);
    expect(document.semantic.nodes).toHaveLength(5);
  });
});
