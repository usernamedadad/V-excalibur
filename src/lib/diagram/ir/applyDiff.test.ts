import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "./factory";
import { applyDiagramDiff, DiagramDiffApplyError } from "./applyDiff";
import { assertDiagramDiffScope, parseDiagramDiff } from "./diff";

function sourceDocument() {
  const document = createDiagramDocument({ id: "editable", kind: "architecture", direction: "LR", now: "2026-09-15T00:00:00.000Z" });
  document.semantic.containers = [{ id: "system", kind: "boundary", label: "系统" }];
  document.semantic.nodes = [
    { id: "client", kind: "client", label: "客户端" },
    { id: "api", kind: "service", label: "接口", parentId: "system" },
    { id: "db", kind: "database", label: "数据库", parentId: "system" },
  ];
  document.semantic.edges = [
    { id: "request", kind: "request", sourceId: "client", targetId: "api", directed: true },
    { id: "query", kind: "query", sourceId: "api", targetId: "db", directed: true },
  ];
  document.projections.excalidraw = { semanticRevision: 0, updatedAt: document.updatedAt, elements: [] };
  return document;
}

describe("semantic diagram diff", () => {
  it("applies semantic operations atomically while preserving stable IDs", () => {
    const source = sourceDocument();
    const result = applyDiagramDiff(source, {
      operations: [
        { op: "update-node", id: "api", changes: { label: "API 网关", importance: "primary" } },
        { op: "add-node", node: { id: "cache", kind: "cache", label: "缓存", parentId: "system" } },
        { op: "add-edge", edge: { id: "cache_read", kind: "query", sourceId: "api", targetId: "cache", directed: true } },
      ],
    }, "2026-09-15T01:00:00.000Z");

    expect(source.semantic.nodes.map((node) => node.id)).toEqual(["client", "api", "db"]);
    expect(result.document.semantic.nodes.find((node) => node.id === "api"))
      .toMatchObject({ id: "api", label: "API 网关", importance: "primary" });
    expect(result.document.semantic.nodes.some((node) => node.id === "cache")).toBe(true);
    expect(result.document.revision).toBe(1);
    expect(result.document.projections.excalidraw?.semanticRevision).toBe(0);
    expect(result.affectedIds).toEqual(expect.arrayContaining(["api", "cache", "cache_read", "system"]));
  });

  it("rolls back invalid references without mutating the source", () => {
    const source = sourceDocument();
    const before = JSON.stringify(source);

    expect(() => applyDiagramDiff(source, {
      operations: [{
        op: "add-edge",
        edge: { id: "broken", kind: "request", sourceId: "missing", targetId: "api", directed: true },
      }],
    })).toThrow(/无效引用或容器结构/);
    expect(JSON.stringify(source)).toBe(before);
  });

  it("rejects missing parents and cyclic container updates", () => {
    const source = sourceDocument();
    expect(() => applyDiagramDiff(source, {
      operations: [{ op: "update-node", id: "api", changes: { parentId: "missing" } }],
    })).toThrow(/无效引用或容器结构/);

    source.semantic.containers.push({ id: "nested", kind: "boundary", label: "子系统", parentId: "system" });
    expect(() => applyDiagramDiff(source, {
      operations: [{ op: "update-container", id: "system", changes: { parentId: "nested" } }],
    })).toThrow(/无效引用或容器结构/);
  });

  it("prevents AI deletion of locked semantic elements", () => {
    const source = sourceDocument();
    source.constraints.locks = [{ elementId: "api", position: true }];

    expect(() => applyDiagramDiff(source, { operations: [{ op: "remove-node", id: "api" }] }))
      .toThrow(new DiagramDiffApplyError("锁定元素不能由 AI 删除：api"));
  });

  it("requires an explicit container child strategy", () => {
    const source = sourceDocument();
    const result = applyDiagramDiff(source, {
      operations: [{ op: "remove-container", id: "system", childStrategy: "reparent" }],
    });

    expect(result.document.semantic.containers).toHaveLength(0);
    expect(result.document.semantic.nodes.find((node) => node.id === "api")?.parentId).toBeUndefined();
    expect(result.affectedIds).toEqual(expect.arrayContaining(["system", "api", "db"]));
  });

  it("rejects a professional semantic violation as one transaction", () => {
    const document = createDiagramDocument({ id: "classes", kind: "class" });
    document.semantic.nodes = [
      { id: "a", kind: "class", label: "A" },
      { id: "b", kind: "class", label: "B" },
    ];
    document.semantic.edges = [{ id: "ab", kind: "inheritance", sourceId: "a", targetId: "b", directed: true }];

    expect(() => applyDiagramDiff(document, {
      operations: [{
        op: "add-edge",
        edge: { id: "ba", kind: "inheritance", sourceId: "b", targetId: "a", directed: true },
      }],
    })).toThrow(/结构约束/);
  });

  it("rejects geometry and styling fields at the protocol boundary", () => {
    expect(() => parseDiagramDiff(JSON.stringify({
      operations: [{ op: "update-node", id: "api", changes: { label: "网关", x: 100 } }],
    }))).toThrow();
  });

  it("rejects semantic operations outside a selected scope", () => {
    expect(() => assertDiagramDiffScope({
      operations: [{ op: "update-node", id: "db", changes: { label: "越界" } }],
    }, ["api"])).toThrow(/超出选区/);
    expect(() => assertDiagramDiffScope({
      operations: [{ op: "update-node", id: "api", changes: { label: "网关" } }],
    }, ["api"])).not.toThrow();
  });
});
