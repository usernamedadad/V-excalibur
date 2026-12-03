import { describe, expect, it } from "vitest";
import type { DiagramSemanticModel } from "../ir/types";
import { classDiagramPlugin } from "./classDiagram";
import { erDiagramPlugin } from "./erDiagram";
import { sequenceDiagramPlugin } from "./sequence";
import { matchMessageReturns } from "./sequence/messages";

describe("core semantic validation", () => {
  it("normalizes visibility and permits enums implementing interfaces", () => {
    const model = classDiagramPlugin.normalize({ nodes: [
      { id: "a", label: "State", kind: "enumeration", data: { attributes: [{ name: "code", visibility: "+" }] } },
      { id: "b", label: "HasCode", kind: "interface" },
    ], containers: [], edges: [{ id: "ab", kind: "implements", sourceId: "a", targetId: "b", directed: true }] });
    expect(model.nodes[0].kind).toBe("enum");
    expect(model.nodes[0].data?.attributes).toEqual([{ name: "code", visibility: "public" }]);
    expect(classDiagramPlugin.validate(model)).toEqual([]);
  });

  it("detects reversed implementation endpoints and malformed members", () => {
    const model: DiagramSemanticModel = { nodes: [
      { id: "i", label: "Interface", kind: "interface", data: { methods: [null] } },
      { id: "c", label: "Class", kind: "class" },
    ], containers: [], edges: [{ id: "ic", kind: "realization", sourceId: "i", targetId: "c", directed: false }] };
    expect(classDiagramPlugin.validate(model).map((item) => item.code)).toEqual(expect.arrayContaining([
      "class-invalid-member", "class-hierarchy-direction", "class-hierarchy-kind-mismatch",
    ]));
  });

  it("does not interpret false strings as PK/FK or nullable, and supports composite markers", () => {
    const model = erDiagramPlugin.normalize({ nodes: [{ id: "a", label: "Record", kind: "entity", data: { fields: [
      { name: "value", primaryKey: "false", foreignKey: "0", nullable: "false" }, "PK FK id: UUID",
    ] } }], containers: [], edges: [] });
    expect(model.nodes[0].data?.fields).toEqual([
      expect.objectContaining({ name: "value", primaryKey: false, foreignKey: false, nullable: false }),
      expect.objectContaining({ name: "id", primaryKey: true, foreignKey: true }),
    ]);
  });

  it("normalizes supported cardinalities and reports explicit invalid values", () => {
    const model = erDiagramPlugin.normalize({ nodes: [
      { id: "a", label: "A", kind: "entity", data: { fields: ["id: UUID"] } },
      { id: "b", label: "B", kind: "entity", data: { fields: ["id: UUID"] } },
    ], containers: [], edges: [{ id: "ab", kind: "one-to-many", sourceId: "a", targetId: "b", directed: false,
      data: { sourceCardinality: 0, targetCardinality: "1..n" } }] });
    expect(model.edges[0].data).toMatchObject({ sourceCardinality: "0", targetCardinality: "1..*" });
    expect(erDiagramPlugin.validate(model).map((item) => item.code)).toContain("er-invalid-cardinality");
  });

  it("matches each return to only one preceding call, innermost first", () => {
    const messages = [
      { id: "one", kind: "call", sourceId: "a", targetId: "b" },
      { id: "two", kind: "call", sourceId: "a", targetId: "b" },
      { id: "r2", kind: "return", sourceId: "b", targetId: "a" },
      { id: "r1", kind: "return", sourceId: "b", targetId: "a" },
      { id: "extra", kind: "return", sourceId: "b", targetId: "a" },
    ];
    const matched = matchMessageReturns(messages);
    expect(matched.size).toBe(2);
    expect(matched.get("two")?.id).toBe("r2");
    expect(matched.get("one")?.id).toBe("r1");
  });

  it("accepts self calls and repeated messages at different times", () => {
    const model = sequenceDiagramPlugin.normalize({ nodes: [{ id: "a", label: "Worker", kind: "participant" }],
      containers: [], edges: [1, 2].map((order) => ({ id: `call-${order}`, kind: "call", sourceId: "a", targetId: "a",
        directed: true, label: "retry", data: { order } })) });
    const codes = sequenceDiagramPlugin.validate(model).map((item) => item.code);
    expect(codes).not.toContain("sequence-missing-participants");
    expect(codes).not.toContain("semantic-duplicate-relation");
  });
});
