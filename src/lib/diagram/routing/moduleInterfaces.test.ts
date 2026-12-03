import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { compileDiagramLayoutCore } from "../layout/compileLayoutCore";
import { buildLayoutGraph } from "../layout/buildLayoutGraph";
import { moduleInterfaceSides } from "./moduleInterfaces";
import { buildRoutingObstacles } from "./obstacles";
import { routeLayoutGraph } from "./orthogonalRouter";

function graph() {
  const document = createDiagramDocument({ id: "regions", kind: "architecture", direction: "TD" });
  document.semantic.containers = [{ id: "one", kind: "group", label: "输入" }, { id: "two", kind: "group", label: "存储" }];
  document.semantic.nodes = [{ id: "a", kind: "service", label: "A", parentId: "one" }, { id: "b", kind: "service", label: "B", parentId: "two" }];
  document.semantic.edges = [{ id: "call", kind: "request", sourceId: "a", targetId: "b", directed: true }];
  const result = buildLayoutGraph(document);
  result.metadata.moduleLayout = { arrangement: "rows", regions: [] };
  result.containers[0] = { ...result.containers[0], width: 1000, height: 200, headingWidth: 150 };
  result.containers[1] = { ...result.containers[1], y: 300, width: 1000, height: 200, headingWidth: 150 };
  result.edges[0].data = { channelIntent: "cross-module" };
  return { document, result };
}

describe("region routing interfaces", () => {
  it("uses sibling region faces regardless of node center distance and reverses returns", () => {
    const { result } = graph();
    expect(moduleInterfaceSides(result, result.edges[0])).toEqual({ source: "bottom", target: "top" });
    expect(moduleInterfaceSides(result, { ...result.edges[0], sourceId: "b", targetId: "a" })).toEqual({ source: "top", target: "bottom" });
    result.metadata.moduleLayout = undefined;
    expect(moduleInterfaceSides(result, result.edges[0])).toBeUndefined();
  });

  it("protects measured headings without blocking all free header space; retains legacy and unknown-heading obstacles", () => {
    const { result } = graph();
    const headings = () => buildRoutingObstacles(result, new Set(["a", "b"]), 0);
    expect(headings()[0].width).toBe(150);
    result.containers[0].headingWidth = undefined;
    expect(headings()[0].width).toBe(1000);
    result.containers[0].headingWidth = 150; result.metadata.moduleLayout = undefined;
    expect(headings()[0].width).toBe(1000);
  });

  it("honors explicit ports, locked routes and preserves all semantic relations in module compilation", async () => {
    const { document } = graph();
    document.intent.moduleLayout = { arrangement: "rows", regions: [{ sourceId: "one", direction: "LR" }, { sourceId: "two", direction: "LR" }] };
    document.semantic.nodes[0].ports = [{ id: "manual", role: "output", side: "left" }];
    document.semantic.edges[0].sourcePortId = "manual";
    const result = await compileDiagramLayoutCore(document, { canvasPresentation: true });
    expect(result.graph.edges).toHaveLength(document.semantic.edges.length);
    const source = result.graph.nodes.find(node => node.id === "a")!;
    expect(result.graph.edges[0].points[0].x).toBe(source.x);
    expect(result.report.metrics.edgeThroughNodeCount).toBe(0);
    result.graph.edges[0].routeLocked = true;
    expect(routeLayoutGraph(result.graph).edges[0]).toEqual(result.graph.edges[0]);
  });
});
