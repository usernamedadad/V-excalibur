import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../../ir/factory";
import { buildLayoutGraph } from "../../layout/buildLayoutGraph";
import { renderExcalidrawProjection } from "./render";

describe("renderExcalidrawProjection", () => {
  it("renders class members, dividers and relationships as editable native elements", () => {
    const document = createDiagramDocument({ id: "class-diagram", kind: "class", direction: "LR" });
    document.semantic.nodes = [
      { id: "user", kind: "class", label: "User", data: { attributes: ["+ id: UUID"], methods: ["+ login(): Session"] } },
      { id: "admin", kind: "class", label: "Admin" },
    ];
    document.semantic.edges = [{ id: "inherits", kind: "inheritance", sourceId: "admin", targetId: "user", directed: true }];
    const layout = buildLayoutGraph(document);
    layout.nodes[0] = { ...layout.nodes[0], x: 0, y: 0 };
    layout.nodes[1] = { ...layout.nodes[1], x: 320, y: 0 };
    layout.edges[0].points = [{ x: 220, y: 60 }, { x: 320, y: 60 }];

    const projection = renderExcalidrawProjection(document, layout, "2026-09-14T00:00:00.000Z");
    const elements = projection.elements as Record<string, unknown>[];

    expect(elements.some((element) => element.type === "image")).toBe(false);
    expect(elements.filter((element) => element.type === "text")).toHaveLength(4);
    expect(elements.filter((element) => element.type === "line").length).toBeGreaterThanOrEqual(2);
    expect(elements.find((element) => element.type === "arrow")).toMatchObject({
      start: { id: "af-admin-shape" },
      end: { id: "af-user-shape" },
      endArrowhead: "triangle_outline",
    });
  });

  it("adds stable semantic metadata to every generated element", () => {
    const document = createDiagramDocument({ id: "metadata", kind: "flowchart" });
    document.semantic.nodes = [{ id: "step", kind: "process", label: "处理请求" }];
    const projection = renderExcalidrawProjection(document, buildLayoutGraph(document));

    expect(projection.elements.every((element) => {
      const data = element.customData as { autoflow?: { semanticId?: string; schemaVersion?: number } } | undefined;
      return data?.autoflow?.semanticId === "step" && data.autoflow.schemaVersion === 2;
    })).toBe(true);
  });

  it.each(["class", "er", "sequence"] as const)(
    "renders %s diagrams without image fallbacks",
    (kind) => {
      const document = createDiagramDocument({ id: `${kind}-native`, kind });
      document.semantic.nodes = [
        { id: "left", kind, label: "Left", data: { attributes: ["id: UUID"] } },
        { id: "right", kind, label: "Right" },
      ];
      document.semantic.edges = [
        { id: "relation", kind: "association", sourceId: "left", targetId: "right", directed: true },
      ];

      const projection = renderExcalidrawProjection(document, buildLayoutGraph(document));

      expect(projection.elements.length).toBeGreaterThan(0);
      expect(projection.elements.some((element) => element.type === "image")).toBe(false);
      expect(projection.elements.every((element) => [
        "rectangle", "ellipse", "diamond", "text", "line", "arrow",
      ].includes(String(element.type)))).toBe(true);
    },
  );
});
