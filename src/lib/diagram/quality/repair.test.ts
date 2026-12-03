import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { buildLayoutGraph } from "../layout/buildLayoutGraph";
import { layoutDiagram } from "../layout/layoutEngine";
import { routeLayoutGraph } from "../routing/orthogonalRouter";
import { evaluateLayoutGraph, repairLayoutGraph } from "./repair";

describe("repairLayoutGraph", () => {
  it("expands text, separates movable overlaps and reroutes edges", () => {
    const document = createDiagramDocument({ id: "repair", direction: "LR" });
    document.semantic.nodes = [
      { id: "a", kind: "service", label: "A" },
      { id: "b", kind: "service", label: "B" },
    ];
    document.semantic.edges = [{ id: "edge", kind: "flow", sourceId: "a", targetId: "b", directed: true }];
    const graph = buildLayoutGraph(document);
    graph.nodes[0] = { ...graph.nodes[0], x: 0, y: 0, height: 10 };
    graph.nodes[1] = { ...graph.nodes[1], x: 20, y: 0 };

    const result = repairLayoutGraph(graph);

    expect(result.report.passed).toBe(true);
    expect(result.graph.nodes[0].height).toBeGreaterThan(10);
    expect(result.graph.edges[0].points.length).toBeGreaterThanOrEqual(2);
  });

  it("preserves conflicting user locks and reports the unresolved overlap", () => {
    const document = createDiagramDocument({ id: "locked" });
    document.semantic.nodes = [
      { id: "a", kind: "service", label: "A" },
      { id: "b", kind: "service", label: "B" },
    ];
    const graph = buildLayoutGraph(document);
    graph.nodes = graph.nodes.map((node) => ({ ...node, x: 0, y: 0, positionLocked: true }));

    const result = repairLayoutGraph(graph);

    expect(result.report.passed).toBe(false);
    expect(result.report.metrics.nodeOverlapCount).toBe(1);
    expect(result.graph.nodes.every((node) => node.x === 0 && node.y === 0)).toBe(true);
  });

  it("meets hard geometry gates for a deterministic 25-node graph", async () => {
    const document = createDiagramDocument({ id: "large-quality", direction: "LR" });
    document.semantic.nodes = Array.from({ length: 25 }, (_, index) => ({
      id: `node_${index}`,
      kind: index % 4 === 0 ? "data" : "service",
      label: `可编辑模块 ${index + 1}`,
    }));
    document.semantic.edges = Array.from({ length: 24 }, (_, index) => ({
      id: `edge_${index}`,
      kind: "flow",
      sourceId: `node_${index}`,
      targetId: `node_${index + 1}`,
      directed: true,
    }));

    const laidOut = await layoutDiagram(buildLayoutGraph(document), { preferWorker: false });
    const result = repairLayoutGraph(routeLayoutGraph(laidOut));

    expect(evaluateLayoutGraph(result.graph).metrics).toMatchObject({
      nodeOverlapCount: 0,
      edgeThroughNodeCount: 0,
      invalidEndpointCount: 0,
      textOverflowCount: 0,
      containerOverflowCount: 0,
    });
    expect(result.report.passed).toBe(true);
  }, 10_000);
});
