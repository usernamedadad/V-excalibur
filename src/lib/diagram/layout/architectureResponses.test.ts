import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { diagramPluginRegistry } from "../plugins/registry";
import { buildCompositionPlan } from "../composition/buildCompositionPlan";
import { buildLayoutGraph } from "./buildLayoutGraph";
import { toElkGraph } from "./elkAdapter";
import { compileDiagramLayout } from "./compileLayout";
import { renderExcalidrawProjection } from "../renderers/excalidraw/render";
import { syncExcalidrawScene } from "../renderers/excalidraw/sync";

function fixture(domain: "documents" | "telemetry") {
  const doc = createDiagramDocument({ id: `responses-${domain}`, kind: "architecture", direction: "TD" });
  const labels = domain === "documents" ? ["Browser", "Editor", "Metadata"] : ["Sensor", "Collector", "Archive"];
  doc.semantic.nodes = labels.map((label, index) => ({ id: `n${index}`, kind: "service", label }));
  doc.semantic.edges = [0, 1].flatMap(index => [
    { id: `call${index}`, kind: "call", sourceId: `n${index}`, targetId: `n${index + 1}`, directed: true, label: "request" },
    { id: `reply${index}`, kind: "return", sourceId: `n${index + 1}`, targetId: `n${index}`, directed: true,
      label: "result", data: { responseTo: `call${index}` } },
  ]);
  return doc;
}

describe("architecture request/response placement", () => {
  it.each(["documents", "telemetry"] as const)("keeps forward ranks and all editable relations in %s", async domain => {
    const doc = fixture(domain);
    const before = structuredClone(doc);
    const hints = diagramPluginRegistry.get(doc.kind).buildLayoutGraph(doc.semantic);
    expect(hints.children.map(node => node.rank)).toEqual([0, 1, 2]);
    expect(hints.primaryBackbone).toEqual(["n0", "n1", "n2"]);
    const plan = buildCompositionPlan(doc, hints);
    expect(plan.relations.every(edge => edge.channelIntent !== "feedback")).toBe(true);
    const graph = buildLayoutGraph(doc, undefined, undefined, hints);
    const elk = toElkGraph(graph);
    expect(elk.edges?.map(edge => edge.id)).toEqual(["call0", "call1"]);
    expect(elk.children?.[0].layoutOptions?.["elk.layered.layering.layerConstraint"]).toBe("FIRST");
    expect(elk.children?.[2].layoutOptions?.["elk.layered.layering.layerConstraint"]).toBe("LAST");
    expect(graph.edges).toHaveLength(4);
    const result = await compileDiagramLayout(doc, { preferWorker: false });
    expect(result.report.passed).toBe(true);
    expect(result.graph.edges.map(edge => edge.id)).toEqual(doc.semantic.edges.map(edge => edge.id));
    expect(result.graph.edges.every(edge => edge.points.length >= 2)).toBe(true);
    for (const edge of result.graph.edges) {
      const source = result.graph.nodes.find(node => node.id === edge.sourceId)!;
      const target = result.graph.nodes.find(node => node.id === edge.targetId)!;
      expect(normalAtNode(source, edge.points[0], edge.points[1])).toBe(true);
      expect(normalAtNode(target, edge.points.at(-1)!, edge.points.at(-2)!)).toBe(true);
    }
    const native = renderExcalidrawProjection(doc, result.graph);
    expect(native.elements.filter(element => element.type === "arrow")).toHaveLength(4);
    expect(syncExcalidrawScene({ ...doc, projections: { excalidraw: native } }, native.elements).semantic).toEqual(doc.semantic);
    expect(doc).toEqual(before);
  });

  it("applies explicit paired return placement consistently to flowchart", () => {
    const doc = { ...fixture("documents"), kind: "flowchart" as const };
    const hints = diagramPluginRegistry.get(doc.kind).buildLayoutGraph(doc.semantic);
    const graph = buildLayoutGraph(doc, undefined, undefined, hints);
    expect(toElkGraph(graph).edges).toHaveLength(2);
    expect(graph.edges).toHaveLength(4);
  });

  it("keeps an explicitly requested feedback loop", () => {
    const doc = fixture("documents");
    doc.semantic.edges[1].data = { responseTo: "call0", channelIntent: "feedback" };
    const hints = diagramPluginRegistry.get(doc.kind).buildLayoutGraph(doc.semantic);
    expect(toElkGraph(buildLayoutGraph(doc, undefined, undefined, hints)).edges?.some(edge => edge.id === "reply0")).toBe(true);
    expect(buildCompositionPlan(doc, hints).relations.find(edge => edge.sourceId === "reply0")?.channelIntent).toBe("feedback");
  });

  it("preserves locked positions, routes and explicit ports during compilation", async () => {
    const doc = fixture("documents");
    doc.semantic.nodes[0].ports = [{ id: "out", role: "output", side: "left" }];
    doc.semantic.edges[0].sourcePortId = "out";
    const previous = (await compileDiagramLayout(doc, { preferWorker: false })).graph;
    doc.constraints.locks = [{ elementId: "n0", position: true }, { elementId: "reply0", route: true }];
    const result = await compileDiagramLayout(doc, { preferWorker: false, previous });
    expect(result.graph.nodes[0].x).toBe(previous.nodes[0].x);
    expect(result.graph.nodes[0].y).toBe(previous.nodes[0].y);
    expect(result.graph.edges[1].points).toEqual(previous.edges[1].points);
    expect(result.graph.edges[0].sourcePortId).toBe("out");
    expect(result.graph.edges[0].points[0].x).toBe(result.graph.nodes[0].x);
  });
});

function normalAtNode(node: { x: number; y: number; width: number; height: number },
  port: { x: number; y: number }, next: { x: number; y: number }): boolean {
  return (port.x === node.x && next.y === port.y && next.x < port.x)
    || (port.x === node.x + node.width && next.y === port.y && next.x > port.x)
    || (port.y === node.y && next.x === port.x && next.y < port.y)
    || (port.y === node.y + node.height && next.x === port.x && next.y > port.y);
}
