import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { parseDiagramDocument } from "../ir/schema";
import { compileDiagramLayoutCore } from "./compileLayoutCore";
import { arrangeRegionContents } from "./regionContents";
import { buildLayoutGraph } from "./buildLayoutGraph";

function fixture(layout: "grid" | "flow" | "list", nested = false) {
  const doc = createDiagramDocument({ kind: "architecture", direction: "LR" });
  doc.semantic.containers = [{ id: "services", kind: "module", label: "并列组件" }];
  if (nested) {
    doc.semantic.containers[0].parentId = "system";
    doc.semantic.containers.push({ id: "system", kind: "system", label: "系统" });
  }
  doc.semantic.nodes = Array.from({ length: 4 }, (_, i) => ({ id: `s${i}`, kind: "service", label: `组件${i}`, parentId: "services" }));
  doc.semantic.edges = Array.from({ length: 3 }, (_, i) => ({ id: `e${i}`, kind: "call", sourceId: `s${i}`, targetId: `s${i + 1}`, directed: true }));
  doc.intent.moduleLayout = { arrangement: "rows", regions: [{ sourceId: "services", direction: "LR", layout, wrapAfter: 2 }] };
  return doc;
}

describe("explicit local organization", () => {
  it("preserves a user's resized card while arranging its peers", async () => {
    const doc = fixture("grid");
    const { graph: previous } = await compileDiagramLayoutCore(doc, { canvasPresentation: true });
    previous.nodes[0].width += 80;
    doc.constraints.locks = [{ elementId: "s0", size: true }];
    const { graph } = await compileDiagramLayoutCore(doc, { canvasPresentation: true, previous });
    expect(graph.nodes[0].width).toBe(previous.nodes[0].width);
  });
  it.each([false, true])("keeps connected peers in a balanced grid, nested=%s", async nested => {
    const doc = fixture("grid", nested), semantic = structuredClone(doc.semantic);
    const { graph } = await compileDiagramLayoutCore(doc, { canvasPresentation: true });
    const [a, b, c, d] = graph.nodes;
    expect(a.y).toBe(b.y); expect(c.y).toBe(d.y);
    expect(a.x).toBe(c.x); expect(b.x).toBe(d.x);
    expect(new Set(graph.nodes.map(n => n.width)).size).toBe(1);
    expect(graph.edges.map(e => e.id)).toEqual(semantic.edges.map(e => e.id));
    expect(doc.semantic).toEqual(semantic);
  });

  it("uses a list or real flow independently, and retains legacy documents without a mode", async () => {
    const list = await compileDiagramLayoutCore(fixture("list"), { canvasPresentation: true });
    expect(new Set(list.graph.nodes.map(n => n.y)).size).toBe(1);
    const flow = await compileDiagramLayoutCore(fixture("flow"), { canvasPresentation: true });
    expect(flow.graph.nodes[1].x).toBeGreaterThan(flow.graph.nodes[0].x);
    const legacy = fixture("flow"); delete legacy.intent.moduleLayout!.regions[0].layout;
    expect(() => parseDiagramDocument(legacy)).not.toThrow();
    const invalid = fixture("grid");
    Object.assign(invalid.intent.moduleLayout!.regions[0], { layout: "unknown" });
    expect(() => parseDiagramDocument(invalid)).toThrow();
  });

  it.each(["TD", "RL", "BT"] as const)("supports %s reading and never repositions locked nodes", direction => {
    const doc = fixture("grid");
    const graph = buildLayoutGraph(doc);
    const hint = { ...doc.intent.moduleLayout!.regions[0], direction };
    const arranged = arrangeRegionContents(graph, hint)!;
    expect(arranged.nodes).toHaveLength(4);
    expect(new Set(arranged.nodes.map(n => `${n.x},${n.y}`)).size).toBe(4);
    graph.nodes[0].positionLocked = true;
    expect(arrangeRegionContents(graph, hint)).toBeUndefined();
  });
});
