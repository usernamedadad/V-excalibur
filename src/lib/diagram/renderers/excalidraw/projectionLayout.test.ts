import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../../ir/factory";
import { layoutGraphFromExcalidrawProjection } from "./projectionLayout";
import { buildLayoutGraph } from "../../layout/buildLayoutGraph";
import { routeLayoutGraph } from "../../routing/orthogonalRouter";

describe("layoutGraphFromExcalidrawProjection", () => {
  it("preserves unchanged native labels when incremental editing locks their routes", () => {
    const document = createDiagramDocument({ id: "label-edit", kind: "flowchart" });
    document.semantic.nodes = [{ id: "a", kind: "step", label: "A" }, { id: "b", kind: "step", label: "B" }];
    document.semantic.edges = [{ id: "next", kind: "flow", sourceId: "a", targetId: "b", directed: true, label: "Keep relationship" }];
    document.constraints.locks = [{ elementId: "next", route: true }];
    const bounds = { x: 100, y: 20, width: 120, height: 18 };
    const previous = layoutGraphFromExcalidrawProjection(document, [
      sceneElement("node", "a", { x: 0, y: 100, width: 100, height: 60 }),
      sceneElement("node", "b", { x: 400, y: 100, width: 100, height: 60 }),
      sceneElement("edge", "next", { x: 100, y: 130, points: [[0, 0], [300, 0]] }),
      { id: "label", type: "text", text: "Keep relationship", ...bounds,
        customData: { autoflow: { semanticId: "next", role: "edge-label", schemaVersion: 2, semanticRevision: 0 } } },
    ]);
    const graph = buildLayoutGraph(document, previous);
    expect(graph.edges[0].labelBounds).toEqual(bounds);
    expect(routeLayoutGraph(graph).edges[0]).toMatchObject({ labelBounds: bounds, points: previous.edges[0].points });
    document.semantic.edges[0].label = "New label";
    expect(buildLayoutGraph(document, previous).edges[0].labelBounds).toBeUndefined();
  });
  it("recovers semantic geometry and absolute edge points from an editable scene", () => {
    const document = createDiagramDocument({ id: "edit-layout", kind: "flowchart" });
    document.semantic.nodes = [
      { id: "start", kind: "step", label: "开始" },
      { id: "finish", kind: "step", label: "结束" },
    ];
    document.semantic.edges = [
      { id: "next", kind: "flow", sourceId: "start", targetId: "finish", directed: true },
    ];
    const graph = layoutGraphFromExcalidrawProjection(document, [
      sceneElement("node", "start", { x: 120, y: 80, width: 210, height: 90 }),
      sceneElement("node", "finish", { x: 480, y: 80, width: 180, height: 80 }),
      sceneElement("edge", "next", { x: 330, y: 125, points: [[0, 0], [150, 0]] }),
    ]);

    expect(graph.nodes.find((node) => node.id === "start")).toMatchObject({ x: 120, y: 80, width: 210, height: 90 });
    expect(graph.edges[0].points).toEqual([{ x: 330, y: 125 }, { x: 480, y: 125 }]);
  });
});

function sceneElement(role: "node" | "edge", semanticId: string, geometry: Record<string, unknown>) {
  return {
    id: `af-${semanticId}-${role}`,
    type: role === "edge" ? "arrow" : "rectangle",
    customData: { autoflow: { semanticId, role, schemaVersion: 2, semanticRevision: 0 } },
    ...geometry,
  };
}
