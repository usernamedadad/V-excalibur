import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { diagramPluginRegistry } from "../plugins/registry";
import { buildCompositionPlan } from "../composition/buildCompositionPlan";
import { moduleLayoutSchema, moduleLayoutIssues, inferModuleLayout } from "../composition/moduleLayout";
import { intentAfterNodeDeletion } from "../composition/reconcileIntent";
import { buildLayoutGraph } from "./buildLayoutGraph";
import { layoutModulesFirst } from "./moduleFirstLayout";
import { toElkGraph } from "./elkAdapter";
import { arrangeBackboneModules, wrapModuleFlow } from "./moduleFlow";
import type { LayoutGraph } from "./types";

describe("independent region composition", () => {
  it("organizes architecture peers locally without pretending they are execution phases", async () => {
    const doc = createDiagramDocument({ id: "mixed-regions", kind: "architecture", direction: "TD" });
    doc.semantic.containers = ["business", "support"].map(id => ({ id, kind: "group", label: id }));
    doc.semantic.nodes = ["business", "support"].flatMap(parentId => [0, 1, 2].map(i => ({
      id: `${parentId}_${i}`, kind: "service", label: `Component ${i}`, parentId,
    })));
    doc.semantic.edges = [{ id: "dependency", kind: "call", sourceId: "business_0", targetId: "support_0", directed: true }];
    const snapshot = JSON.stringify(doc.semantic);
    const hint = inferModuleLayout(doc.semantic, doc.kind);
    expect(hint?.arrangement).toBe("flow");
    expect(inferModuleLayout(doc.semantic, "mindmap")).toBeUndefined();
    const graph = buildLayoutGraph(doc);
    graph.metadata.moduleLayout = hint;
    const result = await layoutModulesFirst(graph);
    for (const parentId of ["business", "support"]) {
      const peers = result.nodes.filter(node => node.parentId === parentId);
      expect(new Set(peers.map(node => node.y)).size).toBe(2);
      expect(new Set(peers.map(node => node.x)).size).toBe(2);
    }
    expect(result.edges.map(edge => edge.id)).toEqual(["dependency"]);
    expect(JSON.stringify(doc.semantic)).toBe(snapshot);
    doc.semantic.containers[1].parentId = "business";
    expect(inferModuleLayout(doc.semantic, doc.kind)).toBeUndefined();
  });
  it("wraps measured disconnected peers without discarding components", async () => {
    const doc = createDiagramDocument({ id: "wide-peers", kind: "architecture", direction: "TD" });
    doc.semantic.containers = ["services", "stores"].map(id => ({ id, kind: "group", label: id }));
    doc.semantic.nodes = Array.from({ length: 8 }, (_, i) => ({ id: `peer_${i}`, kind: "service", label: "Editable component", parentId: "services" }));
    const graph = buildLayoutGraph(doc);
    graph.nodes = graph.nodes.map(node => ({ ...node, width: 350, height: 80 }));
    graph.metadata.moduleLayout = { arrangement: "flow", regions: [{ sourceId: "services", direction: "LR", wrapAfter: 6 }] };
    const result = await layoutModulesFirst(graph);
    expect(result.containers[0].width).toBeLessThan(1800);
    expect(new Set(result.nodes.map(node => node.y)).size).toBeGreaterThan(1);
    expect(result.nodes.map(node => node.id)).toEqual(graph.nodes.map(node => node.id));
  });

  it.each(["TD", "BT", "LR", "RL"] as const)("places off-path modules beside their connected main module in %s", direction => {
    const doc = createDiagramDocument({ id: "main-and-branch", kind: "architecture", direction });
    doc.semantic.nodes = ["entry", "business", "store", "support"].map(id => ({ id, kind: "service", label: id }));
    doc.semantic.edges = [
      { id: "first", kind: "call", sourceId: "entry", targetId: "business", directed: true },
      { id: "second", kind: "data", sourceId: "business", targetId: "store", directed: true },
      { id: "configuration", kind: "data", sourceId: "support", targetId: "business", directed: true },
      { id: "monitoring", kind: "data", sourceId: "business", targetId: "support", directed: true },
    ];
    const graph = buildLayoutGraph(doc);
    graph.primaryBackbone = ["entry", "business", "store"];
    graph.metadata.moduleLayout = { arrangement: "flow", regions: [] };
    graph.edges = graph.edges.map(edge => ({ ...edge, data: { compositionRole: ["first", "second"].includes(edge.id) ? "primary" : "auxiliary" } }));
    const result = arrangeBackboneModules(graph)!;
    const business = result.nodes[1], support = result.nodes[3];
    const horizontal = ["LR", "RL"].includes(direction);
    expect(horizontal ? support.y : support.x).toBeGreaterThan(horizontal ? business.y + business.height : business.x + business.width);
    expect(horizontal ? support.x : support.y).toBe(horizontal ? business.x : business.y);
    expect(result.edges).toBe(graph.edges);
    const invalid = { ...graph, edges: graph.edges.map(edge => ({ ...edge, data: {} })) };
    expect(arrangeBackboneModules(invalid)).toBeUndefined();
    expect(arrangeBackboneModules({ ...graph, metadata: { ...graph.metadata, moduleLayout: { arrangement: "rows", regions: [] } } })).toBeUndefined();
  });
  it("keeps native components and relations while folding long region flows", async () => {
    const doc = createDiagramDocument({ id: "two-phases", kind: "data-pipeline", direction: "TD" });
    doc.semantic.containers = [{ id: "prepare", kind: "zone", label: "Prepare" }, { id: "run", kind: "zone", label: "Run" }];
    for (const parentId of ["prepare", "run"]) {
      for (let index = 0; index < 7; index++) {
        const id = `${parentId}_${index}`;
        doc.semantic.nodes.push({ id, kind: "process", label: `Step ${index}`, parentId, description: "Explanation remains editable" });
        if (index) doc.semantic.edges.push({ id: `${id}_edge`, kind: "data", sourceId: `${parentId}_${index - 1}`, targetId: id, directed: true });
      }
    }
    const graph = buildLayoutGraph(doc, undefined, undefined, diagramPluginRegistry.get(doc.kind).buildLayoutGraph(doc.semantic));
    graph.metadata.moduleLayout = { arrangement: "rows", regions: ["prepare", "run"].map(sourceId => ({ sourceId, direction: "LR", wrapAfter: 3 })) };
    const before = JSON.stringify(doc.semantic);
    const result = await layoutModulesFirst(graph);
    expect(JSON.stringify(doc.semantic)).toBe(before);
    expect(result.edges.map(edge => edge.id)).toEqual(graph.edges.map(edge => edge.id));
    expect(result.containers[0].y + result.containers[0].height).toBeLessThan(result.containers[1].y);
    expect(result.containers.every(container => container.width < 1500)).toBe(true);
    expect(new Set(result.nodes.filter(node => node.parentId === "prepare").map(node => node.y)).size).toBeGreaterThan(1);
    for (const node of result.nodes) {
      const container = result.containers.find(item => item.id === node.parentId)!;
      expect(node.x).toBeGreaterThanOrEqual(container.x);
      expect(node.y).toBeGreaterThanOrEqual(container.y + container.titleHeight);
      expect(node.x + node.width).toBeLessThanOrEqual(container.x + container.width);
      expect(node.y + node.height).toBeLessThanOrEqual(container.y + container.height);
    }
  });

  it("preserves parallel branches in the same layer when folding", () => {
    const doc = createDiagramDocument({ id: "branches", kind: "flowchart" });
    doc.semantic.nodes = ["input", "left", "right", "merge", "output"].map(id => ({ id, kind: "process", label: id }));
    const graph = buildLayoutGraph(doc);
    graph.direction = "LR";
    graph.nodes = graph.nodes.map((node, index) => ({ ...node, width: 120, height: 50,
      x: [0, 250, 250, 500, 750][index], y: index === 2 ? 150 : 0 }));
    const result = wrapModuleFlow(graph, { sourceId: "region", direction: "LR", wrapAfter: 2 });
    const left = result.nodes.find(node => node.id === "left")!, right = result.nodes.find(node => node.id === "right")!;
    expect(left.x).toBe(right.x);
    expect(right.y - left.y).toBe(150);
    expect(result.nodes.find(node => node.id === "merge")!.y).toBeGreaterThan(right.y);
  });

  it.each(["architecture", "flowchart", "data-pipeline"] as const)("uses paired return semantics consistently in %s", kind => {
    const doc = createDiagramDocument({ id: "paired", kind });
    doc.semantic.nodes = ["caller", "store", "result"].map(id => ({ id, kind: "service", label: id }));
    doc.semantic.edges = [
      { id: "request", kind: "call", sourceId: "caller", targetId: "store", directed: true },
      { id: "response", kind: "return", sourceId: "store", targetId: "caller", directed: true, data: { responseTo: "request" } },
      { id: "consume", kind: "data", sourceId: "caller", targetId: "result", directed: true },
    ];
    const plugin = diagramPluginRegistry.get(kind), hints = plugin.buildLayoutGraph(doc.semantic);
    const composition = buildCompositionPlan(doc, hints);
    expect(composition.relations.find(edge => edge.sourceId === "response")?.channelIntent).not.toBe("feedback");
    const graph = buildLayoutGraph(doc, undefined, undefined, hints);
    expect(toElkGraph(graph).edges?.map(edge => edge.id)).not.toContain("response");
    expect(graph.edges).toHaveLength(3);
    expect(plugin.validate(doc.semantic).some(item => item.code === "data-pipeline-cycle")).toBe(false);
  });

  it("retains real feedback and unpaired return placement constraints", () => {
    const doc = createDiagramDocument({ id: "feedback", kind: "flowchart" });
    doc.semantic.nodes = ["a", "b"].map(id => ({ id, kind: "process", label: id }));
    doc.semantic.edges = [{ id: "bad-return", kind: "return", sourceId: "b", targetId: "a", directed: true },
      { id: "feedback", kind: "feedback", sourceId: "b", targetId: "a", directed: true }];
    const graph: LayoutGraph = buildLayoutGraph(doc);
    expect(toElkGraph(graph).edges?.map(edge => edge.id)).toEqual(["bad-return", "feedback"]);
  });


  it("rejects unknown, duplicated regions and geometry supplied as layout hints", () => {
    const hint = moduleLayoutSchema.parse({ arrangement: "rows", regions: [{ sourceId: "missing", direction: "LR" }, { sourceId: "missing", direction: "TD" }] });
    expect(moduleLayoutIssues(hint, { containers: [] })).toHaveLength(3);
    expect(moduleLayoutSchema.safeParse({ ...hint, x: 20 }).success).toBe(false);
  });

  it("applies a measured width guard when the model omits wrapAfter", () => {
    const doc = createDiagramDocument({ id: "long", kind: "flowchart", direction: "LR" });
    doc.semantic.nodes = Array.from({ length: 8 }, (_, i) => ({ id: `step_${i}`, kind: "process", label: `Step ${i}` }));
    const graph = buildLayoutGraph(doc);
    graph.nodes = graph.nodes.map((node, index) => ({ ...node, x: index * 430, y: 0, width: 350, height: 80 }));
    const result = wrapModuleFlow(graph, { sourceId: "region", direction: "LR" });
    expect(result.width).toBeLessThan(1800);
    expect(new Set(result.nodes.map(node => node.y)).size).toBeGreaterThan(1);
    expect(result.nodes.map(node => node.id)).toEqual(graph.nodes.map(node => node.id));
  });

  it("does not mistake hierarchy for two execution phases, and removes deleted region references", () => {
    const doc = createDiagramDocument({ id: "knowledge", kind: "mindmap" });
    doc.semantic.containers = ["one", "two"].map(id => ({ id, kind: "group", label: id }));
    for (const parentId of ["one", "two"]) {
      for (let i = 0; i < 3; i++) doc.semantic.nodes.push({ id: `${parentId}_${i}`, kind: "topic", label: "Topic", parentId });
      for (let i = 1; i < 3; i++) doc.semantic.edges.push({ id: `${parentId}_edge_${i}`, kind: "hierarchy", sourceId: `${parentId}_0`, targetId: `${parentId}_${i}`, directed: true });
    }
    expect(inferModuleLayout(doc.semantic)).toBeUndefined();
    doc.intent.moduleLayout = { arrangement: "rows", regions: [{ sourceId: "one", direction: "LR" }, { sourceId: "two", direction: "TD" }] };
    expect(intentAfterNodeDeletion(doc.intent, doc.semantic.nodes, [{ id: "two" }]).moduleLayout?.regions).toEqual([{ sourceId: "two", direction: "TD" }]);
  });
});
