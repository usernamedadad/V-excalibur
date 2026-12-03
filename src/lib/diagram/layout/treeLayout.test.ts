import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import type { DiagramDirection, DiagramDocument } from "../ir/types";
import { buildLayoutGraph } from "./buildLayoutGraph";
import { compileDiagramLayout } from "./compileLayout";
import { canLayoutTree, describeRootedTree } from "./treeLayout";
import { renderExcalidrawProjection } from "../renderers/excalidraw/render";
import { syncExcalidrawScene } from "../renderers/excalidraw/sync";

function example(direction: DiagramDirection = "TD", kind: "mindmap" | "organization" = "mindmap") {
  const document = createDiagramDocument({ id: "unequal-tree", kind, direction });
  document.semantic.nodes = [
    { id: "root", kind: "topic", label: "Collection care / 分类说明" },
    { id: "a", kind: "category", label: "First category", data: { order: 2 } },
    { id: "b", kind: "category", label: "另一类别", data: { order: 1 } },
    { id: "a1", kind: "point", label: "A substantially longer note requiring its own readable branch" },
    { id: "a2", kind: "point", label: "Separate point" },
    { id: "a3", kind: "point", label: "第三项" },
    { id: "b1", kind: "point", label: "Only item", data: { order: 1 } },
  ];
  document.semantic.edges = [["root", "a"], ["root", "b"], ["a", "a1"], ["a", "a2"], ["a", "a3"], ["b", "b1"]]
    .map(([sourceId, targetId], index) => ({ id: `e${index}`, kind: "hierarchy", sourceId, targetId,
      directed: true, label: index === 2 ? "Retain this explicit relation" : undefined }));
  return document;
}

describe("compact rooted tree layout", () => {
  it.each(["TD", "BT", "LR", "RL"] as const)("aligns depth bands and bounds parent branches in %s", async direction => {
    const document = example(direction);
    const semantic = structuredClone(document.semantic);
    const result = await compileDiagramLayout(document, { preferWorker: false });
    const repeated = await compileDiagramLayout(document, { preferWorker: false });
    const nodes = new Map(result.graph.nodes.map(node => [node.id, node]));
    const horizontal = direction === "LR" || direction === "RL";
    const primary = (id: string) => horizontal ? nodes.get(id)!.x : nodes.get(id)!.y;
    const secondary = (id: string) => horizontal ? nodes.get(id)!.y : nodes.get(id)!.x;
    expect(result.graph.metadata.engineVersion).toBe("tidy-tree-1");
    expect(result.graph.nodes).toEqual(repeated.graph.nodes);
    expect(result.graph.edges).toEqual(repeated.graph.edges);
    expect(primary("a")).toBe(primary("b"));
    expect(secondary("b")).toBeLessThan(secondary("a"));
    expect(result.report.passed).toBe(true);
    expect(result.report.metrics).toMatchObject({ nodeOverlapCount: 0, edgeThroughNodeCount: 0,
      edgeCrossingCount: 0, invalidEndpointCount: 0, textOverflowCount: 0, labelCollisionCount: 0 });
    expect(result.graph.edges.every(edge => edge.points.length <= 4)).toBe(true);
    for (const edge of result.graph.edges) {
      const first = edge.points[0], next = edge.points[1];
      const last = edge.points.at(-1)!, previous = edge.points.at(-2)!;
      expect(horizontal ? first.y === next.y : first.x === next.x, edge.id).toBe(true);
      expect(horizontal ? last.y === previous.y : last.x === previous.x, edge.id).toBe(true);
    }
    const forward = direction === "TD" || direction === "LR";
    expect(forward ? primary("root") < primary("a") : primary("root") > primary("a")).toBe(true);
    expect(document.semantic).toEqual(semantic);
    expect(result.graph.edges.find(edge => edge.id === "e2")!.label).toBe("Retain this explicit relation");
  });

  it("preserves editable semantics, identifiers and native file roundtrips", async () => {
    const document = example("TD", "organization");
    const compiled = await compileDiagramLayout(document, { preferWorker: false });
    const excalidraw = renderExcalidrawProjection(document, compiled.graph, document.updatedAt);
    const source = { ...document, projections: { excalidraw } };
    expect(syncExcalidrawScene(source, excalidraw.elements).semantic).toEqual(document.semantic);
    const edited = structuredClone(excalidraw.elements);
    edited.find(element => element.id === "af-a-node-title")!.text = "Edited category";
    const saved = JSON.parse(JSON.stringify(syncExcalidrawScene(source, edited))) as DiagramDocument;
    expect(saved.semantic.nodes.find(node => node.id === "a")!.label).toBe("Edited category");
    expect(saved.semantic.edges).toEqual(document.semantic.edges);
  });

  it.each(["position", "route", "ports", "container"])("declines %s constraints instead of overriding user work", async constraint => {
    const document = example();
    const previous = (await compileDiagramLayout(document, { preferWorker: false })).graph;
    if (constraint === "position") document.constraints.locks = [{ elementId: "a", position: true }];
    if (constraint === "route") document.constraints.locks = [{ elementId: "e0", route: true }];
    if (constraint === "ports") {
      document.semantic.nodes[0].ports = [{ id: "out", role: "output", side: "right" }];
      document.semantic.edges[0].sourcePortId = "out";
    }
    if (constraint === "container") {
      document.semantic.containers = [{ id: "group", kind: "group", label: "Group" }];
      document.semantic.nodes[1].parentId = "group";
    }
    expect(canLayoutTree(buildLayoutGraph(document, previous))).toBe(false);
    const result = await compileDiagramLayout(document, { previous, preferWorker: false });
    expect(result.graph.metadata.engine).toBe("elk");
    if (constraint === "position") expect(result.graph.nodes.find(node => node.id === "a"))
      .toMatchObject({ x: previous.nodes.find(node => node.id === "a")!.x, y: previous.nodes.find(node => node.id === "a")!.y });
    if (constraint === "route") expect(result.graph.edges[0].points).toEqual(previous.edges[0].points);
  });

  it("rejects cycles, forests, duplicate parents and missing endpoints without semantic repair", () => {
    const nodes = ["a", "b", "c"].map((id, order) => ({ id, order }));
    const edge = (sourceId: string, targetId: string) => ({ sourceId, targetId, directed: true });
    for (const edges of [[edge("a", "b")], [edge("a", "b"), edge("b", "a")],
      [edge("a", "c"), edge("b", "c")], [edge("a", "b"), edge("b", "absent")]]) {
      expect(describeRootedTree(nodes, edges)).toBeUndefined();
    }
  });

  it("does not specialize an ordinary flowchart even if its topology is a tree", async () => {
    const document = example();
    document.kind = "flowchart";
    document.intent.kind = "flowchart";
    expect((await compileDiagramLayout(document, { preferWorker: false })).graph.metadata.engine).toBe("elk");
  });
});
