import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../diagram/ir/factory";
import { buildLayoutGraph } from "../diagram/layout/buildLayoutGraph";
import { sceneToExcalidrawProjection } from "./adapters/excalidraw";
import { sceneFromDiagram } from "./fromDiagram";
import { assertSceneDocument } from "./validate";

describe("DiagramDocument to Scene IR", () => {
  it.each(["architecture", "network"] as const)("does not depict a %s API gateway as a decision", kind => {
    const document = createDiagramDocument({ id: "gateway-meaning", kind });
    document.semantic.nodes = [{ id: "gw", kind: "gateway", label: "API 网关" }];
    const scene = sceneFromDiagram(document, buildLayoutGraph(document));
    const gateway = scene.elements.find(element => element.id === "af-gw-shape");
    expect(gateway).toMatchObject({ type: "shape", shape: "rectangle", style: { roundness: null } });
    expect(sceneToExcalidrawProjection(scene).elements.find(element => element.id === "af-gw-shape"))
      .toMatchObject({ type: "rectangle", roundness: null });
  });

  it.each(["flowchart", "activity", "bpmn", "swimlane"] as const)("retains actual %s decision gateways", kind => {
    const document = createDiagramDocument({ id: "decision-gateway", kind });
    document.semantic.nodes = [{ id: "decision", kind: "gateway", label: "通过？" }];
    expect(sceneFromDiagram(document, buildLayoutGraph(document)).elements.find(element => element.id === "af-decision-shape"))
      .toMatchObject({ type: "shape", shape: "diamond" });
  });
  it.each(["initial", "fork", "join"])("keeps %s outgoing connectors visible on white canvas", (kind) => {
    const document = createDiagramDocument({ id: "activity-colors", kind: "activity" });
    document.semantic.nodes = [{ id: "source", kind, label: "" }, { id: "target", kind: "action", label: "执行" }];
    document.semantic.edges = [{ id: "control", kind: "control-flow", sourceId: "source", targetId: "target", directed: true }];
    const scene = sceneFromDiagram(document, buildLayoutGraph(document));
    expect(scene.elements.find(element => element.id === "af-control-edge")?.style?.strokeColor).toBe("#212529");
  });
  it("paints crisp coordinated connectors above filled nodes and masks routes behind labels", () => {
    const document = createDiagramDocument({ id: "readable-flow", kind: "flowchart" });
    document.semantic.nodes = [
      { id: "source", kind: "process", label: "选择" },
      { id: "target", kind: "end", label: "完成" },
    ];
    document.semantic.edges = [{ id: "next", sourceId: "source", targetId: "target", kind: "control", directed: true, label: "继续" }];
    const layout = buildLayoutGraph(document);
    layout.edges[0].points = [{ x: 60, y: 70 }, { x: 60, y: 140 }];
    layout.edges[0].labelBounds = { x: 30, y: 90, width: 40, height: 20 };
    const before = structuredClone(layout);
    const scene = sceneFromDiagram(document, layout);
    const source = scene.elements.find(element => element.id === "af-source-shape")!;
    const title = scene.elements.find(element => element.id === "af-source-node-title")!;
    const target = scene.elements.find(element => element.id === "af-target-shape")!;
    const arrow = scene.elements.find(element => element.id === "af-next-edge")!;
    const label = scene.elements.find(element => element.id === "af-next-edge-label")!;
    const backing = scene.elements.find(element => element.id === "af-next-label-backing")!;
    expect(source.style?.roughness).toBe(0);
    expect(arrow.style?.roughness).toBe(0);
    expect(arrow.style?.strokeColor).toBe(title.style?.strokeColor);
    expect(label.style?.strokeColor).toBe(arrow.style?.strokeColor);
    expect(arrow.order).toBeGreaterThan(target.order);
    expect(backing.order).toBeGreaterThan(arrow.order);
    expect(label.order).toBeGreaterThan(backing.order);
    expect(label.groupIds).toEqual(backing.groupIds);
    expect(backing).toMatchObject({ type: "shape", x: 26, y: 88, width: 48, height: 24 });
    expect(layout).toEqual(before);
  });
  it("creates deterministic editable primitives with complete semantic source mapping", () => {
    const document = createDiagramDocument({ id: "scene-class", kind: "class", direction: "LR" });
    document.semantic.nodes = [
      { id: "user", kind: "class", label: "User", data: { attributes: ["id: UUID"] } },
      { id: "admin", kind: "class", label: "Admin" },
    ];
    document.semantic.edges = [
      { id: "inherits", kind: "inheritance", sourceId: "admin", targetId: "user", directed: true },
    ];
    const layout = buildLayoutGraph(document);
    layout.nodes[0] = { ...layout.nodes[0], x: 0, y: 0 };
    layout.nodes[1] = { ...layout.nodes[1], x: 320, y: 0 };
    layout.edges[0].points = [{ x: 220, y: 60 }, { x: 320, y: 60 }];

    const scene = sceneFromDiagram(document, layout);
    const repeated = sceneFromDiagram(document, layout);
    assertSceneDocument(scene);

    expect(scene.elements.map((element) => element.id)).toEqual(repeated.elements.map((element) => element.id));
    expect(scene.elements.every((element) => element.sourceRef.documentId === document.id)).toBe(true);
    expect(scene.elements.every((element) => element.sourceRef.semanticId.length > 0)).toBe(true);
    expect(scene.elements.find((element) => element.id === "af-inherits-edge")).toMatchObject({
      type: "connector",
      sourceBinding: { elementId: "af-admin-shape" },
      targetBinding: { elementId: "af-user-shape" },
      endArrowhead: "triangle_outline",
    });
  });

  it("adapts Scene IR to native Excalidraw skeleton elements without losing metadata", () => {
    const document = createDiagramDocument({ id: "scene-flow", kind: "flowchart" });
    document.semantic.nodes = [{ id: "step", kind: "process", label: "处理请求" }];
    const projection = sceneToExcalidrawProjection(
      sceneFromDiagram(document, buildLayoutGraph(document)),
      "2026-09-17T00:00:00.000Z",
    );

    expect(projection.updatedAt).toBe("2026-09-17T00:00:00.000Z");
    expect(projection.elements.every((element) => element.type !== "image")).toBe(true);
    expect(projection.elements.every((element) => (
      element.customData as { autoflow?: { semanticId?: string } }
    ).autoflow?.semanticId === "step")).toBe(true);
  });

  it.each(["flowchart", "architecture", "sequence", "state"] as const)(
    "centers single-title %s nodes in both axes",
    (kind) => {
      const document = createDiagramDocument({ id: `center-${kind}`, kind });
      document.semantic.nodes = [{ id: "step", kind: "process", label: "处理请求" }];
      const layout = buildLayoutGraph(document);
      layout.nodes[0] = { ...layout.nodes[0], x: 80, y: 120 };
      const node = layout.nodes[0];
      const scene = sceneFromDiagram(document, layout);
      const title = scene.elements.find((element) => element.id === "af-step-node-title");
      const projected = sceneToExcalidrawProjection(scene).elements.find((element) => element.id === title?.id);

      expect(title).toMatchObject({
        type: "text", x: node.x + node.width / 2, y: node.y + node.height / 2,
        textAlign: "center", verticalAlign: "middle",
      });
      expect(projected).toMatchObject({ textAlign: "center", verticalAlign: "middle" });
    },
  );

  it("centers a class header while keeping editable members left-aligned", () => {
    const document = createDiagramDocument({ id: "center-class", kind: "class" });
    document.semantic.nodes = [{ id: "user", kind: "class", label: "User", data: { attributes: ["id: UUID"] } }];
    const node = buildLayoutGraph(document).nodes[0];
    const scene = sceneFromDiagram(document, buildLayoutGraph(document));
    const title = scene.elements.find((element) => element.id === "af-user-node-title");
    const member = scene.elements.find((element) => element.sourceRef.role === "member");

    expect(title).toMatchObject({
      type: "text", x: node.x + node.width / 2,
      y: node.y + 10 + node.sections[0].height / 2,
      textAlign: "center", verticalAlign: "middle",
    });
    expect(member).toMatchObject({ type: "text", x: node.x + 18, textAlign: "left", verticalAlign: "top" });
  });

  it("renders restrained module palette roles without changing Scene semantics", () => {
    const document = createDiagramDocument({ id: "scene-module", kind: "architecture" });
    document.semantic.containers = [{ id: "module", kind: "zone", label: "Module" }];
    const layout = buildLayoutGraph(document);
    layout.containers[0].paletteRole = "accent-2";

    const container = sceneFromDiagram(document, layout).elements
      .find((element) => element.id === "af-module-shape");

    expect(container?.style).toMatchObject({ backgroundColor: "#f3faf7", strokeColor: "#2f9e74" });
    expect(container?.sourceRef).toMatchObject({ semanticId: "module", role: "container" });
  });
});
