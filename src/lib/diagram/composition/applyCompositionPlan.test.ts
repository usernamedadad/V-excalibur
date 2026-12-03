import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { buildLayoutGraph } from "../layout/buildLayoutGraph";
import { toElkGraph } from "../layout/elkAdapter";
import { diagramPluginRegistry } from "../plugins/registry";
import { applyCompositionPlan } from "./applyCompositionPlan";
import { buildCompositionPlan } from "./buildCompositionPlan";

describe("applyCompositionPlan", () => {
  it("carries module palette and routing intent into the layout graph", () => {
    const document = createDiagramDocument({ id: "composition-layout", kind: "architecture" });
    document.semantic.containers = [
      { id: "one", kind: "zone", label: "One" },
      { id: "two", kind: "zone", label: "Two" },
    ];
    document.semantic.nodes = [
      { id: "source", kind: "service", label: "Source", parentId: "one" },
      { id: "target", kind: "service", label: "Target", parentId: "two" },
    ];
    document.semantic.edges = [
      { id: "cross", kind: "flow", sourceId: "source", targetId: "target", directed: true },
    ];
    const hints = diagramPluginRegistry.get(document.kind).buildLayoutGraph(document.semantic);
    const plan = buildCompositionPlan(document, hints);
    const graph = applyCompositionPlan(buildLayoutGraph(document, undefined, undefined, hints), plan);

    expect(graph.containers.map((container) => container.paletteRole)).toEqual(["accent-1", "accent-2"]);
    expect(graph.edges[0].data).toMatchObject({
      compositionRole: "primary",
      channelIntent: "cross-module",
      layoutSourceElementId: "source",
      layoutTargetElementId: "target",
    });
  });

  it("keeps plugin-specific layout endpoints available to ELK constraints", () => {
    const document = createDiagramDocument({ id: "hierarchy-layout", kind: "class", direction: "TD" });
    document.semantic.nodes = [
      { id: "base", kind: "class", label: "Base" },
      { id: "child", kind: "class", label: "Child" },
    ];
    document.semantic.edges = [
      { id: "inherits", kind: "inheritance", sourceId: "child", targetId: "base", directed: true },
    ];
    const hints = diagramPluginRegistry.get(document.kind).buildLayoutGraph(document.semantic);
    const plan = buildCompositionPlan(document, hints);
    const graph = applyCompositionPlan(buildLayoutGraph(document, undefined, undefined, hints), plan);
    const elk = toElkGraph(graph);

    expect(graph.edges[0].data).toMatchObject({
      layoutSourceElementId: "base",
      layoutTargetElementId: "child",
    });
    expect(elk.children?.find((node) => node.id === "base")?.layoutOptions)
      .toMatchObject({ "elk.layered.layering.layerConstraint": "FIRST" });
    expect(elk.children?.find((node) => node.id === "child")?.layoutOptions)
      .toMatchObject({ "elk.layered.layering.layerConstraint": "LAST" });
  });
});
