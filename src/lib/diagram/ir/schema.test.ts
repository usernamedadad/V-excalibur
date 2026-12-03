import { describe, expect, it } from "vitest";
import { cloneDiagramDocument } from "./clone";
import { createDiagramDocument, createSemanticEdge, createSemanticNode } from "./factory";
import { parseDiagramDocument, safeParseDiagramDocument } from "./schema";

describe("Diagram IR v2 schema", () => {
  it("round-trips a valid document", () => {
    const document = createDiagramDocument({ id: "diagram_test", kind: "architecture", now: "2026-09-14T00:00:00.000Z" });
    const gateway = createSemanticNode("Gateway", "service");
    const orders = createSemanticNode("Orders", "service");
    document.semantic.nodes.push(gateway, orders);
    document.semantic.edges.push(createSemanticEdge(gateway.id, orders.id, "request"));

    expect(parseDiagramDocument(JSON.parse(JSON.stringify(document)))).toEqual(document);
    expect(cloneDiagramDocument(document)).not.toBe(document);
  });

  it("rejects duplicate ids and dangling edges", () => {
    const document = createDiagramDocument({ id: "diagram_test" });
    document.semantic.nodes = [
      { id: "same", kind: "generic", label: "A" },
      { id: "same", kind: "generic", label: "B" },
    ];
    document.semantic.edges = [
      { id: "edge", kind: "association", sourceId: "same", targetId: "missing", directed: true },
    ];

    const result = safeParseDiagramDocument(document);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue: { message: string }) => issue.message).join(" ")).toMatch(/唯一|无效端点/);
    }
  });

  it("rejects container cycles and missing ports", () => {
    const document = createDiagramDocument({ id: "diagram_test" });
    document.semantic.containers = [
      { id: "one", kind: "group", label: "One", parentId: "two" },
      { id: "two", kind: "group", label: "Two", parentId: "one" },
    ];
    document.semantic.nodes = [{ id: "node", kind: "service", label: "Node", ports: [] }];
    document.semantic.edges = [{
      id: "edge",
      kind: "request",
      sourceId: "node",
      targetId: "one",
      sourcePortId: "missing",
      directed: true,
    }];

    expect(safeParseDiagramDocument(document).success).toBe(false);
  });
});
