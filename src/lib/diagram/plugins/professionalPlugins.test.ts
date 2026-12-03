import { describe, expect, it } from "vitest";
import type { DiagramSemanticModel } from "../ir/types";
import { classDiagramPlugin } from "./classDiagram";
import { erDiagramPlugin } from "./erDiagram";
import { createDiagramDocument } from "../ir/factory";
import { compileDiagramLayout } from "../layout/compileLayout";
import { renderExcalidrawProjection } from "../renderers/excalidraw/render";

describe("class diagram plugin", () => {
  it("normalizes UML relationships and layers parents before children", () => {
    const model = semantic([
      { id: "base", kind: "class", label: "Base" },
      { id: "child", kind: "class", label: "Child" },
    ], [{ id: "extends", kind: "extends", sourceId: "child", targetId: "base", directed: true }]);

    const normalized = classDiagramPlugin.normalize(model);
    const hints = classDiagramPlugin.buildLayoutGraph(normalized);

    expect(normalized.edges[0].kind).toBe("inheritance");
    expect(hints.children.find((child) => child.id === "base")?.rank).toBe(0);
    expect(hints.children.find((child) => child.id === "child")?.rank).toBe(1);
    expect(hints.edges[0]).toMatchObject({ sourceId: "base", targetId: "child" });
    expect(hints.verticalGap).toBe(120);
  });

  it("rejects inheritance cycles and reports duplicate members", () => {
    const model = semantic([
      { id: "a", kind: "class", label: "A", data: { attributes: ["id: UUID", "id: UUID"] } },
      { id: "b", kind: "class", label: "B" },
    ], [
      { id: "ab", kind: "inheritance", sourceId: "a", targetId: "b", directed: true },
      { id: "ba", kind: "inheritance", sourceId: "b", targetId: "a", directed: true },
    ]);

    const codes = classDiagramPlugin.validate(model).map((diagnostic) => diagnostic.code);

    expect(codes).toEqual(expect.arrayContaining(["class-inheritance-cycle", "class-duplicate-member"]));
  });

  it("compiles inheritance top-down with editable members and native UML arrows", async () => {
    const document = createDiagramDocument({ id: "accounts-class", kind: "class", direction: "TD" });
    document.semantic = classDiagramPlugin.normalize(semantic([
      { id: "base", kind: "class", label: "Account", data: { attributes: [{ name: "id", type: "UUID", visibility: "protected" }] } },
      { id: "child", kind: "class", label: "PremiumAccount", data: { methods: [{ name: "discount", returnType: "number", visibility: "public" }] } },
    ], [{ id: "inherits", kind: "inheritance", sourceId: "child", targetId: "base", directed: true }]));

    const compiled = await compileDiagramLayout(document, { preferWorker: false });
    const base = compiled.graph.nodes.find((node) => node.id === "base")!;
    const child = compiled.graph.nodes.find((node) => node.id === "child")!;
    const excalidraw = renderExcalidrawProjection(document, compiled.graph);

    expect(base.y).toBeLessThan(child.y);
    expect(compiled.report.passed).toBe(true);
    expect(excalidraw.elements.find((element) => element.id === "af-inherits-edge"))
      .toMatchObject({ type: "arrow", endArrowhead: "triangle_outline" });
  });
});

describe("ER diagram plugin", () => {
  it("normalizes editable field metadata and infers cardinality from relationship kind", () => {
    const model = semantic([
      { id: "user", kind: "table", label: "User", data: { columns: ["PK id: UUID", { name: "email", type: "varchar", nullable: true }] } },
      { id: "order", kind: "entity", label: "Order", data: { fields: [{ name: "user_id", type: "UUID", fk: true }] } },
    ], [{ id: "orders", kind: "1:N", sourceId: "user", targetId: "order", directed: true }]);

    const normalized = erDiagramPlugin.normalize(model);
    const edge = normalized.edges[0];
    const fields = normalized.nodes[0].data?.fields as Record<string, unknown>[];

    expect(normalized.nodes.every((node) => node.kind === "entity")).toBe(true);
    expect(fields[0]).toMatchObject({ name: "id", type: "UUID", primaryKey: true });
    expect(fields[1]).toMatchObject({ name: "email", nullable: true });
    expect(edge).toMatchObject({
      kind: "one-to-many",
      directed: false,
      label: "1 — 0..*",
      data: { sourceCardinality: "1", targetCardinality: "0..*" },
    });
    expect(erDiagramPlugin.validate(normalized).some((item) => item.code === "er-missing-cardinality")).toBe(false);
  });

  it("reports entities without fields and relationships without cardinality", () => {
    const model = semantic([
      { id: "left", kind: "entity", label: "Left" },
      { id: "right", kind: "entity", label: "Right" },
    ], [{ id: "relation", kind: "relationship", sourceId: "left", targetId: "right", directed: false }]);

    const codes = erDiagramPlugin.validate(model).map((diagnostic) => diagnostic.code);

    expect(codes).toEqual(expect.arrayContaining(["er-missing-fields", "er-missing-cardinality"]));
  });

  it("compiles native editable ER fields and cardinality in both projections", async () => {
    const document = createDiagramDocument({ id: "school-er", kind: "er", direction: "LR" });
    document.semantic = erDiagramPlugin.normalize(semantic([
      { id: "student", kind: "entity", label: "学生", data: { fields: ["PK id: UUID", "name: varchar"] } },
      { id: "record", kind: "entity", label: "选课记录", data: { fields: ["PK id: UUID", "FK student_id: UUID"] } },
    ], [{ id: "enrolls", kind: "one-to-many", sourceId: "student", targetId: "record", directed: false }]));

    const compiled = await compileDiagramLayout(document, { preferWorker: false });
    const excalidraw = renderExcalidrawProjection(document, compiled.graph);
    const relation = excalidraw.elements.find((element) => element.id === "af-enrolls-edge");
    const relationLabel = excalidraw.elements.find((element) => element.id === "af-enrolls-edge-label");

    expect(compiled.report.passed).toBe(true);
    expect(relation).toMatchObject({
      type: "arrow",
      startArrowhead: "crowfoot_one",
      endArrowhead: "crowfoot_many",
    });
    expect(excalidraw.elements.some((element) => element.type === "image")).toBe(false);
    expect(relationLabel).toMatchObject({
      type: "text",
      text: "1 — 0..*",
      customData: { autoflow: { semanticId: "enrolls", role: "edge-label" } },
    });
  });
});

function semantic(
  nodes: DiagramSemanticModel["nodes"],
  edges: DiagramSemanticModel["edges"],
): DiagramSemanticModel {
  return { nodes, edges, containers: [] };
}
