import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { flowchartPlugin } from "../plugins/flowchart";
import { buildLayoutGraph } from "./buildLayoutGraph";
import { toElkGraph } from "./elkAdapter";

describe("toElkGraph plugin constraints", () => {
  it("preserves plugin order and maps rank and routing priority to ELK", () => {
    const document = createDiagramDocument({ id: "ordered-flow", kind: "flowchart", direction: "LR" });
    document.semantic.nodes = [
      { id: "z_start", kind: "event", label: "开始", importance: "primary" },
      { id: "a_middle", kind: "task", label: "处理", importance: "primary" },
      { id: "b_finish", kind: "event", label: "结束", importance: "primary" },
    ];
    document.semantic.edges = [
      { id: "edge_z", kind: "flow", sourceId: "z_start", targetId: "a_middle", directed: true, importance: "primary" },
      { id: "edge_a", kind: "flow", sourceId: "a_middle", targetId: "b_finish", directed: true, importance: "primary" },
    ];
    const hints = flowchartPlugin.buildLayoutGraph(document.semantic);
    const graph = buildLayoutGraph(document, undefined, undefined, hints);

    const elk = toElkGraph(graph);

    expect(elk.children?.map((child) => child.id)).toEqual(["z_start", "a_middle", "b_finish"]);
    expect(elk.children?.[0].layoutOptions?.["elk.layered.layering.layerConstraint"]).toBe("FIRST");
    expect(elk.children?.[2].layoutOptions?.["elk.layered.layering.layerConstraint"]).toBe("LAST");
    expect(elk.edges?.[0].layoutOptions?.["elk.layered.priority.direction"]).toBe("200");
  });

  it("does not add contradictory first and last constraints to a cycle", () => {
    const document = createDiagramDocument({ id: "cycle", kind: "flowchart" });
    document.semantic.nodes = [
      { id: "a", kind: "task", label: "A" },
      { id: "b", kind: "task", label: "B" },
    ];
    document.semantic.edges = [
      { id: "ab", kind: "flow", sourceId: "a", targetId: "b", directed: true },
      { id: "ba", kind: "flow", sourceId: "b", targetId: "a", directed: true },
    ];
    const hints = flowchartPlugin.buildLayoutGraph(document.semantic);

    const elk = toElkGraph(buildLayoutGraph(document, undefined, undefined, hints));

    expect(elk.children?.every((child) => !child.layoutOptions?.["elk.layered.layering.layerConstraint"])).toBe(true);
  });

  it("does not force a ranked node to the first or last layer against its edges", () => {
    const document = createDiagramDocument({ id: "rank-conflict", kind: "architecture", direction: "LR" });
    document.semantic.nodes = [
      { id: "source", kind: "service", label: "Source" },
      { id: "first-ranked", kind: "service", label: "First ranked" },
      { id: "last-ranked", kind: "service", label: "Last ranked" },
      { id: "target", kind: "service", label: "Target" },
    ];
    document.semantic.edges = [
      { id: "incoming", kind: "flow", sourceId: "source", targetId: "first-ranked", directed: true },
      { id: "outgoing", kind: "flow", sourceId: "last-ranked", targetId: "target", directed: true },
    ];
    const graph = buildLayoutGraph(document);
    graph.nodes.find((node) => node.id === "source")!.rank = 0;
    graph.nodes.find((node) => node.id === "first-ranked")!.rank = 0;
    graph.nodes.find((node) => node.id === "last-ranked")!.rank = 2;
    graph.nodes.find((node) => node.id === "target")!.rank = 2;

    const elk = toElkGraph(graph);
    const first = elk.children?.find((child) => child.id === "first-ranked");
    const last = elk.children?.find((child) => child.id === "last-ranked");

    expect(first?.layoutOptions?.["elk.layered.layering.layerConstraint"]).toBeUndefined();
    expect(last?.layoutOptions?.["elk.layered.layering.layerConstraint"]).toBeUndefined();
  });
});
