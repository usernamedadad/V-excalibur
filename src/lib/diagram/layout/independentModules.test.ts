import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { parseDiagramDocument } from "../ir/schema";
import { intentAfterNodeDeletion } from "../composition/reconcileIntent";
import { compileDiagramLayoutCore } from "./compileLayoutCore";
import { buildLayoutGraph } from "./buildLayoutGraph";
import { canUseModuleFirstLayout, layoutModulesFirst } from "./moduleFirstLayout";

function drawing() {
  const doc = createDiagramDocument({ kind: "architecture", direction: "TD" });
  doc.semantic.containers = ["main", "entry", "side", "data"].map(id => ({ id, kind: "zone", label: id }));
  doc.semantic.nodes = [
    { id: "input", kind: "client", label: "独立入口" },
    { id: "output", kind: "result", label: "独立输出" },
    { id: "gateway", kind: "service", label: "入口组件", parentId: "entry" },
    { id: "a", kind: "service", label: "组件一", parentId: "main" },
    { id: "b", kind: "service", label: "组件二", parentId: "main" },
    { id: "support", kind: "service", label: "支撑", parentId: "side" },
    { id: "store", kind: "database", label: "数据", parentId: "data" },
  ];
  doc.semantic.edges = [
    { id: "request", kind: "call", sourceId: "input", targetId: "gateway", directed: true },
    { id: "work", kind: "call", sourceId: "gateway", targetId: "a", directed: true },
    { id: "result", kind: "data", sourceId: "store", targetId: "output", directed: true },
  ];
  doc.intent.moduleLayout = { arrangement: "rows", regions: [
    { sourceId: "main", direction: "LR", layout: "grid", wrapAfter: 2 },
    { sourceId: "entry", direction: "TD", layout: "list", placement: { relativeTo: "main", side: "above" } },
    { sourceId: "side", direction: "TD", layout: "list", placement: { relativeTo: "main", side: "right" } },
    { sourceId: "data", direction: "LR", layout: "list", placement: { relativeTo: "main", side: "below" } },
    { sourceId: "input", direction: "TD", placement: { relativeTo: "entry", side: "above" } },
    { sourceId: "output", direction: "TD", placement: { relativeTo: "data", side: "below" } },
  ] };
  return doc;
}

describe("independent components in relative module design", () => {
  it("puts the independent input before the entry and output after the data without changing semantics", async () => {
    const doc = drawing();
    parseDiagramDocument(doc);
    const semantic = structuredClone(doc.semantic);
    const { graph } = await compileDiagramLayoutCore(doc, { canvasPresentation: true });
    const input = graph.nodes.find(n => n.id === "input")!, output = graph.nodes.find(n => n.id === "output")!;
    const entry = graph.containers.find(n => n.id === "entry")!, data = graph.containers.find(n => n.id === "data")!;
    expect(input.y + input.height).toBeLessThan(entry.y);
    expect(output.y).toBeGreaterThan(data.y + data.height);
    expect(input.x + input.width / 2).toBeCloseTo(entry.x + entry.width / 2);
    expect(graph.edges.map(e => e.id)).toEqual(semantic.edges.map(e => e.id));
    expect(doc.semantic).toEqual(semantic);
    expect(input.parentId).toBeUndefined();
    const bounds = [...graph.nodes.filter(n => !n.parentId), ...graph.containers];
    for (let i = 0; i < bounds.length; i++) for (const other of bounds.slice(i + 1)) {
      const n = bounds[i];
      expect(n.x >= other.x + other.width || other.x >= n.x + n.width
        || n.y >= other.y + other.height || other.y >= n.y + n.height).toBe(true);
    }
  });

  it("executes component positioning inside nested containers with the same contract", async () => {
    const doc = drawing();
    doc.semantic.containers.push({ id: "outer", kind: "zone", label: "整体" });
    doc.semantic.containers.filter(c => c.id !== "outer").forEach(c => { c.parentId = "outer"; });
    doc.semantic.nodes.filter(n => !n.parentId).forEach(n => { n.parentId = "outer"; });
    doc.intent.moduleLayout!.regions.push({ sourceId: "outer", direction: "LR", layout: "grid" });
    parseDiagramDocument(doc);
    const graph = buildLayoutGraph(doc);
    graph.metadata.moduleLayout = doc.intent.moduleLayout;
    const result = await layoutModulesFirst(graph);
    const input = result.nodes.find(n => n.id === "input")!, entry = result.containers.find(c => c.id === "entry")!;
    const outer = result.containers.find(c => c.id === "outer")!;
    expect(input.y + input.height).toBeLessThan(entry.y);
    expect(input.parentId).toBe("outer");
    expect(input.x).toBeGreaterThanOrEqual(outer.x);
    expect(input.y).toBeGreaterThanOrEqual(outer.y);
  });

  it("allows a region to reference a same-level component, including a single-region drawing", async () => {
    const doc = drawing();
    doc.semantic.containers = doc.semantic.containers.slice(0, 1);
    doc.semantic.nodes = doc.semantic.nodes.filter(n => n.id === "input" || n.parentId === "main");
    doc.semantic.edges = [];
    doc.intent.moduleLayout = { arrangement: "rows", regions: [
      { sourceId: "main", direction: "LR", placement: { relativeTo: "input", side: "below" } },
    ] };
    parseDiagramDocument(doc);
    const graph = buildLayoutGraph(doc);
    graph.metadata.moduleLayout = doc.intent.moduleLayout;
    expect(canUseModuleFirstLayout(graph)).toBe(true);
    const result = await layoutModulesFirst(graph);
    expect(result.containers[0].y).toBeGreaterThan(result.nodes.find(n => n.id === "input")!.y);
  });

  it("rejects cross-level, missing, cyclic and local-layout component hints", () => {
    const doc = drawing(), hint = doc.intent.moduleLayout!.regions.find(r => r.sourceId === "input")!;
    for (const id of ["a", "missing", "input"]) {
      hint.placement!.relativeTo = id;
      expect(() => parseDiagramDocument(doc)).toThrow();
    }
    hint.placement!.relativeTo = "entry";
    doc.intent.moduleLayout!.regions[1].placement = { relativeTo: "input", side: "below" };
    expect(() => parseDiagramDocument(doc)).toThrow();
    doc.intent.moduleLayout!.regions[1].placement = { relativeTo: "main", side: "above" };
    hint.layout = "grid";
    expect(() => parseDiagramDocument(doc)).toThrow();
  });

  it.each([true, false])("aligns independently stacked main regions by their own axis (side region: %s)", async attached => {
    const doc = drawing();
    doc.intent.moduleLayout!.regions = doc.intent.moduleLayout!.regions.filter(r => !["input", "output"].includes(r.sourceId));
    delete doc.intent.moduleLayout!.regions[1].placement;
    delete doc.intent.moduleLayout!.regions[3].placement;
    if (!attached) delete doc.intent.moduleLayout!.regions[2].placement;
    doc.semantic.nodes = doc.semantic.nodes.filter(n => n.parentId);
    doc.semantic.edges = [];
    const { graph } = await compileDiagramLayoutCore(doc, { canvasPresentation: true });
    const byId = new Map(graph.containers.map(c => [c.id, c]));
    const main = byId.get("main")!, entry = byId.get("entry")!, data = byId.get("data")!, side = byId.get("side")!;
    expect(entry.x + entry.width / 2).toBeCloseTo(main.x + main.width / 2);
    expect(data.x + data.width / 2).toBeCloseTo(main.x + main.width / 2);
    if (attached) expect(side.x).toBeGreaterThan(main.x + main.width);
    else expect(side.x + side.width / 2).toBeCloseTo(main.x + main.width / 2);
  });

  it("clears only stale positioning hints after an anchor is deleted", () => {
    const doc = drawing();
    const unchanged = intentAfterNodeDeletion(doc.intent, doc.semantic.nodes, doc.semantic.containers);
    expect(unchanged.moduleLayout).toEqual(doc.intent.moduleLayout);
    const withoutEntry = intentAfterNodeDeletion(doc.intent, doc.semantic.nodes, doc.semantic.containers.filter(c => c.id !== "entry"));
    expect(withoutEntry.moduleLayout!.regions.some(r => r.sourceId === "input")).toBe(false);
    expect(withoutEntry.moduleLayout!.regions.find(r => r.sourceId === "main")!.layout).toBe("grid");
    const componentAnchor = structuredClone(doc.intent);
    componentAnchor.moduleLayout!.regions[3].placement = { relativeTo: "input", side: "below" };
    const withoutInput = intentAfterNodeDeletion(componentAnchor, doc.semantic.nodes.filter(n => n.id !== "input"), doc.semantic.containers);
    expect(withoutInput.moduleLayout!.regions.find(r => r.sourceId === "data")).toMatchObject({ sourceId: "data", layout: "list" });
    expect(withoutInput.moduleLayout!.regions.find(r => r.sourceId === "data")!.placement).toBeUndefined();
  });
});
