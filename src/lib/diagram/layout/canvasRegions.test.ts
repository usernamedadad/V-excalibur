import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { parseDiagramDocument } from "../ir/schema";
import { inferKnowledgeContainment, presentationIssues } from "../composition/presentation";
import { compileDiagramLayoutCore } from "./compileLayoutCore";
import { calculateSemanticNodeSize, measureTextBlock, type ExcalidrawTextMeasurements } from "./textMetrics";
import { renderExcalidrawProjection } from "../renderers/excalidraw/render";
import { syncExcalidrawScene } from "../renderers/excalidraw/sync";
import type { ExcalidrawSkeletonElement } from "../renderers/excalidraw/types";

function example() {
  const document = createDiagramDocument({ id: "canvas-test", kind: "mindmap", title: "Mixed 中文 2026" });
  document.semantic.nodes = [{ id: "root", kind: "topic", label: "主题" }];
  for (let index = 0; index < 4; index += 1) {
    const group = `group-${index}`;
    document.semantic.nodes.push({ id: group, kind: "topic", label: `领域 ${index}` });
    document.semantic.edges.push({ id: `root-${index}`, kind: "hierarchy", sourceId: "root", targetId: group, directed: false });
    for (let item = 0; item <= index; item += 1) {
      const id = `item-${index}-${item}`;
      document.semantic.nodes.push({ id, kind: "topic", label: `知识点 ${item}`, description: "说明仍然可见" });
      document.semantic.edges.push({ id: `member-${index}-${item}`, kind: "hierarchy", sourceId: group, targetId: id, directed: false });
    }
  }
  document.intent.canvas = { layout: "around", anchorId: "root", regions: [0, 1, 2, 3].map(index => ({
    sourceId: `group-${index}`, itemIds: document.semantic.nodes.filter(node => node.id.startsWith(`item-${index}-`)).map(node => node.id),
  })) };
  const measurements: ExcalidrawTextMeasurements = { nodes: {}, canvas: {} };
  for (const node of document.semantic.nodes) {
    measurements.nodes[node.id] = calculateSemanticNodeSize(node);
    measurements.canvas[node.id] = {
      label: measureTextBlock(node.label, { fontSize: node.id === "root" ? 28 : node.id.startsWith("group") ? 24 : 20, lineHeight: 1.25 }),
      ...(node.description ? { description: measureTextBlock(node.description, { fontSize: 16, lineHeight: 1.25 }) } : {}),
    };
  }
  return { document, measurements };
}

describe("native canvas presentation", () => {
  it("renders a complete node-based knowledge hierarchy as containment without changing semantics", async () => {
    const { document, measurements } = example();
    delete document.intent.canvas;
    document.semantic.edges.forEach(edge => { edge.directed = true; });
    const snapshot = JSON.stringify(document.semantic);
    expect(inferKnowledgeContainment(document)?.layout).toBe("nested");
    const result = await compileDiagramLayoutCore(document, { canvasPresentation: true, textMeasurements: measurements });
    expect(result.graph.metadata.engineVersion).toBe("canvas-regions-1");
    expect(result.graph.metadata.containedEdgeIds).toHaveLength(document.semantic.edges.length);
    expect(result.graph.nodes.every(node => node.presentation === "item")).toBe(true);
    expect(result.graph.edges).toHaveLength(0);
    expect(JSON.stringify(document.semantic)).toBe(snapshot);
    document.intent.userSelectedDirection = true;
    expect(inferKnowledgeContainment(document)).toBeUndefined();
    document.intent.userSelectedDirection = false;
    document.semantic.edges.push({ id: "independent", kind: "call", sourceId: "item-0-0", targetId: "item-1-0", directed: true });
    expect(inferKnowledgeContainment(document)).toBeUndefined();
    document.semantic.edges.pop();
    document.semantic.nodes.push({ id: "third-level", kind: "topic", label: "Detail" });
    document.semantic.edges.push({ id: "deeper", kind: "hierarchy", sourceId: "item-0-0", targetId: "third-level", directed: true });
    expect(inferKnowledgeContainment(document)).toBeUndefined();
  });
  it("balances peers around the real center while retaining every semantic relation", async () => {
    const { document, measurements } = example();
    parseDiagramDocument(document);
    const result = await compileDiagramLayoutCore(document, { canvasPresentation: true, textMeasurements: measurements });
    const { graph } = result;
    expect(new Set(graph.containers.map(region => `${region.width}:${region.height}`)).size).toBe(1);
    const root = graph.nodes.find(node => node.id === "root")!;
    expect(root.x + root.width / 2).toBeCloseTo(graph.width / 2);
    expect(root.y + root.height / 2).toBeCloseTo(graph.height / 2);
    expect(graph.metadata.containedEdgeIds).toHaveLength(10);
    expect(document.semantic.edges).toHaveLength(14);
    const projection = renderExcalidrawProjection(document, graph);
    expect((projection.elements as ExcalidrawSkeletonElement[]).filter(element => element.customData.autoflow.role === "node-description")).toHaveLength(10);
    expect(projection.elements.some(element => element.id === "af-item-0-0-shape")).toBe(false);
    expect(projection.elements.filter(element => element.type === "text").every(element => element.fontFamily === 5)).toBe(true);
  });

  it("keeps text edits, moved regions, deletion and stable bindings valid", async () => {
    const { document, measurements } = example();
    const { graph } = await compileDiagramLayoutCore(document, { canvasPresentation: true, textMeasurements: measurements });
    document.projections.excalidraw = renderExcalidrawProjection(document, graph);
    const elements = structuredClone(document.projections.excalidraw.elements) as ExcalidrawSkeletonElement[];
    elements.find(element => element.id === "af-item-0-0-node-title")!.text = "用户修改";
    elements.find(element => element.id === "af-item-0-0-node-description")!.text = "用户说明";
    elements.find(element => element.id === "af-group-0-shape")!.x += 60;
    const edited = syncExcalidrawScene(document, elements);
    expect(edited.semantic.nodes.find(node => node.id === "item-0-0")).toMatchObject({ label: "用户修改", description: "用户说明" });
    expect(edited.constraints.locks).toContainEqual({ elementId: "group-0", position: true });
    const deleted = syncExcalidrawScene(edited, elements.filter(element => !element.id.startsWith("af-item-0-0-")));
    expect(deleted.semantic.nodes.some(node => node.id === "item-0-0")).toBe(false);
    expect(deleted.intent.canvas?.regions.some(region => region.sourceId === "group-0")).toBe(false);
    parseDiagramDocument(deleted);
  });

  it("expresses existing hierarchy as containment without hiding independent relationships", async () => {
    const { document, measurements } = example();
    document.intent.canvas!.layout = "nested";
    const { graph } = await compileDiagramLayoutCore(document, { canvasPresentation: true, textMeasurements: measurements });
    expect(graph.containers.filter(container => container.parentId === "root")).toHaveLength(4);
    expect(graph.edges).toHaveLength(0);
    document.semantic.edges.push({ id: "real-dependency", kind: "dependency", sourceId: "item-0-0", targetId: "item-1-0", directed: true });
    expect(presentationIssues(document.intent.canvas!, document.semantic).some(message => message.includes("独立关系"))).toBe(true);
  });

  it("allows a user to add a real connection to a formerly unframed item", async () => {
    const { document, measurements } = example();
    const { graph } = await compileDiagramLayoutCore(document, { canvasPresentation: true, textMeasurements: measurements });
    document.projections.excalidraw = renderExcalidrawProjection(document, graph);
    const elements = structuredClone(document.projections.excalidraw.elements);
    elements.push({ id: "user-arrow", type: "arrow", x: 0, y: 0, points: [[0, 0], [100, 0]],
      startBinding: { elementId: "af-item-0-0-node-title" }, endBinding: { elementId: "af-item-1-0-node-title" } });
    const edited = syncExcalidrawScene(document, elements);
    expect(edited.semantic.edges.some(edge => edge.kind === "user-connection")).toBe(true);
    expect(edited.intent.canvas?.regions.flatMap(region => region.itemIds)).not.toContain("item-0-0");
    parseDiagramDocument(edited);
  });

  it("preserves a wrapped nested heading and editable description through save and recompile", async () => {
    const { document, measurements } = example();
    document.intent.canvas!.layout = "nested";
    const root = document.semantic.nodes.find(node => node.id === "root")!;
    root.label = "AI 应用开发知识结构与重要主题的完整概览";
    root.description = "保留全部知识主题及说明，不表达领域之间的流程关系。";
    measurements.canvas.root = {
      label: measureTextBlock(root.label, { fontSize: 28, maxWidth: 160, lineHeight: 1.25 }),
      description: measureTextBlock(root.description, { fontSize: 16, maxWidth: 160, lineHeight: 1.25 }),
    };
    const { graph } = await compileDiagramLayoutCore(document, { canvasPresentation: true, textMeasurements: measurements });
    const outer = graph.containers.find(container => container.id === "root")!;
    expect(outer.titleLines).toEqual(measurements.canvas.root.label.lines);
    expect(outer.descriptionLines).toEqual(measurements.canvas.root.description!.lines);
    for (const region of graph.containers.filter(container => container.parentId === "root")) {
      expect(region.y).toBeGreaterThan(outer.y + outer.titleHeight);
      expect(region.x).toBeGreaterThan(outer.x);
      expect(region.x + region.width).toBeLessThan(outer.x + outer.width);
      expect(region.y + region.height).toBeLessThan(outer.y + outer.height);
    }
    document.projections.excalidraw = renderExcalidrawProjection(document, graph);
    const elements = structuredClone(document.projections.excalidraw.elements) as ExcalidrawSkeletonElement[];
    expect(elements.find(element => element.id === "af-root-node-title")!.fontSize).toBe(28);
    const description = elements.find(element => element.id === "af-root-node-description")!;
    expect(description.text).toBe(measurements.canvas.root.description!.lines.join("\n"));
    description.text = "用户修改后的主题说明";
    const saved = parseDiagramDocument(JSON.parse(JSON.stringify(syncExcalidrawScene(document, elements))));
    expect(saved.semantic.nodes.find(node => node.id === "root")!.description).toBe(description.text);
    measurements.canvas.root.description = measureTextBlock(String(description.text), { fontSize: 16, lineHeight: 1.25 });
    const rebuilt = await compileDiagramLayoutCore(saved, { canvasPresentation: true, textMeasurements: measurements });
    expect(renderExcalidrawProjection(saved, rebuilt.graph).elements.find(element => element.id === description.id)!.text).toBe(description.text);
  });

  it("uses complete semantic containment when a model omits the optional canvas hint", async () => {
    const { document, measurements } = example();
    document.kind = "generic";
    document.intent.kind = "generic";
    delete document.intent.canvas;
    document.semantic.containers = document.semantic.nodes.filter(node => !node.id.startsWith("item-")).map(node => ({
      id: node.id, kind: "group", label: node.label, ...(node.id !== "root" ? { parentId: "root" } : { data: { description: "容器主题说明" } }),
    }));
    document.semantic.nodes = document.semantic.nodes.filter(node => node.id.startsWith("item-"));
    for (const node of document.semantic.nodes) {
      node.parentId = document.semantic.edges.find(edge => edge.targetId === node.id)!.sourceId;
    }
    measurements.canvas.root.description = measureTextBlock("容器主题说明", { fontSize: 16, lineHeight: 1.25 });
    const semanticBefore = JSON.stringify(document.semantic);
    expect(inferKnowledgeContainment(document)?.anchorId).toBe("root");
    const { graph } = await compileDiagramLayoutCore(document, { canvasPresentation: true, textMeasurements: measurements });
    expect(graph.metadata.engineVersion).toBe("canvas-regions-1");
    expect(graph.containers.filter(container => container.id === "root")).toHaveLength(1);
    expect(graph.containers.filter(container => container.parentId === "root")).toHaveLength(4);
    expect(graph.edges).toHaveLength(0);
    const projection = renderExcalidrawProjection(document, graph);
    const description = projection.elements.find(element => element.id === "af-root-node-description")!;
    expect(description.text).toBe("容器主题说明");
    expect(projection.elements.find(element => element.id === "af-root-container-title")).toBeDefined();
    expect(JSON.stringify(document.semantic)).toBe(semanticBefore);
    document.projections.excalidraw = projection;
    const elements = structuredClone(projection.elements);
    elements.find(element => element.id === description.id)!.text = "修改后的容器说明";
    expect(syncExcalidrawScene(document, elements).semantic.containers.find(container => container.id === "root")!.data?.description).toBe("修改后的容器说明");
    document.semantic.edges.push({ id: "real-data", kind: "dependency", sourceId: "item-0-0", targetId: "item-1-0", directed: true });
    expect(inferKnowledgeContainment(document)).toBeUndefined();
    document.semantic.edges.pop();
    document.semantic.nodes[0].data = { fields: ["保留字段"] };
    expect(inferKnowledgeContainment(document)).toBeUndefined();
    delete document.semantic.nodes[0].data;
    document.kind = "architecture";
    expect(inferKnowledgeContainment(document)).toBeUndefined();
  });
});
