import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { architecturePlugin } from "../plugins/architecture";
import { buildLayoutGraph } from "./buildLayoutGraph";
import { canUseModuleFirstLayout, layoutModulesFirst } from "./moduleFirstLayout";

describe("module-first layout", () => {
  it("lays out module contents before positioning peer modules", async () => {
    const document = createDiagramDocument({ id: "module-first", kind: "architecture", direction: "LR" });
    document.semantic.containers = [
      { id: "frontend", kind: "zone", label: "Frontend" },
      { id: "backend", kind: "zone", label: "Backend" },
    ];
    document.semantic.nodes = [
      { id: "web", kind: "client", label: "Web", parentId: "frontend" },
      { id: "state", kind: "store", label: "State", parentId: "frontend" },
      { id: "api", kind: "gateway", label: "API", parentId: "backend" },
      { id: "service", kind: "service", label: "Service", parentId: "backend" },
    ];
    document.semantic.edges = [
      { id: "front", kind: "flow", sourceId: "web", targetId: "state", directed: true },
      { id: "request", kind: "flow", sourceId: "web", targetId: "api", directed: true },
      { id: "call", kind: "flow", sourceId: "api", targetId: "service", directed: true },
    ];
    const hints = architecturePlugin.buildLayoutGraph(document.semantic);
    const graph = buildLayoutGraph(document, undefined, undefined, hints);

    const result = await layoutModulesFirst(graph);

    expect(result.metadata.engineVersion).toBe("module-first-v1");
    expect(result.containers).toHaveLength(2);
    expect(overlap(result.containers[0], result.containers[1])).toBe(false);
    for (const node of result.nodes) {
      const container = result.containers.find((item) => item.id === node.parentId)!;
      expect(contains(container, node), node.id).toBe(true);
    }
    expect(result.nodes.find((node) => node.id === "web")?.x)
      .toBeLessThan(result.nodes.find((node) => node.id === "api")!.x);
  });

  it("recursively lays out nested modules while keeping every descendant contained", async () => {
    const document = createDiagramDocument({ id: "module-fallback", kind: "architecture" });
    document.semantic.containers = [
      { id: "outer", kind: "zone", label: "Outer" },
      { id: "inner", kind: "zone", label: "Inner", parentId: "outer" },
    ];
    document.semantic.nodes = [{ id: "node", kind: "service", label: "Node", parentId: "inner" }];
    const graph = buildLayoutGraph(document);

    expect(canUseModuleFirstLayout(graph)).toBe(true);
    const result = await layoutModulesFirst(graph);
    const outer = result.containers.find((container) => container.id === "outer")!;
    const inner = result.containers.find((container) => container.id === "inner")!;
    const node = result.nodes.find((item) => item.id === "node")!;
    expect(result.metadata.engineVersion).toBe("module-first-v2");
    expect(contains(outer, inner)).toBe(true);
    expect(contains(inner, node)).toBe(true);
    expect(node.parentId).toBe("inner");
    expect(inner.parentId).toBe("outer");
  });

  it("keeps manually locked and professional lane graphs on the compound path", () => {
    const document = createDiagramDocument({ id: "module-locked", kind: "architecture" });
    document.semantic.containers = [
      { id: "one", kind: "zone", label: "One" },
      { id: "two", kind: "zone", label: "Two" },
    ];
    document.semantic.nodes = [{ id: "node", kind: "service", label: "Node", parentId: "one" }];
    const graph = buildLayoutGraph(document);
    graph.nodes[0].positionLocked = true;
    expect(canUseModuleFirstLayout(graph)).toBe(false);

    graph.nodes[0].positionLocked = false;
    graph.metadata.layoutStrategy = "bpmn";
    graph.containers = graph.containers.map((container) => ({ ...container, kind: "lane" }));
    expect(canUseModuleFirstLayout(graph)).toBe(false);
  });
});

function contains(
  outer: { x: number; y: number; width: number; height: number },
  inner: { x: number; y: number; width: number; height: number },
): boolean {
  return inner.x >= outer.x && inner.y >= outer.y
    && inner.x + inner.width <= outer.x + outer.width
    && inner.y + inner.height <= outer.y + outer.height;
}

function overlap(
  left: { x: number; y: number; width: number; height: number },
  right: { x: number; y: number; width: number; height: number },
): boolean {
  return left.x < right.x + right.width && left.x + left.width > right.x
    && left.y < right.y + right.height && left.y + left.height > right.y;
}
