import { describe, expect, it } from "vitest";
import { evaluateSemanticQuality, normalizeSemanticModel } from "./semanticQuality";

describe("semantic quality", () => {
  it("asks for a concrete output artifact without changing unrelated generic nodes", () => {
    const base = { nodes: [
      { id: "source", kind: "input", label: "患者记录" },
      { id: "out", kind: "output", label: "最终响应" },
    ], containers: [], edges: [{ id: "e", kind: "data", sourceId: "source", targetId: "out", directed: true,
      label: "分诊建议" }] };
    expect(evaluateSemanticQuality(base).filter((item) => item.code === "semantic-generic-output-label"))
      .toContainEqual(expect.objectContaining({ elementIds: ["out"] }));
    base.nodes[1].label = "分诊建议";
    expect(evaluateSemanticQuality(base).some((item) => item.code === "semantic-generic-output-label")).toBe(false);
    base.nodes[1].label = "最终响应";
    base.nodes[1].kind = "service";
    expect(evaluateSemanticQuality(base).some((item) => item.code === "semantic-generic-output-label")).toBe(false);
  });

  it("counts nested container membership independently of array order", () => {
    const parent = { id: "p", kind: "group", label: "Platform" };
    const child = { id: "c", kind: "group", label: "Services", parentId: "p" };
    for (const containers of [[parent, child], [child, parent]]) {
      const result = evaluateSemanticQuality({ containers, edges: [],
        nodes: [{ id: "n", kind: "service", label: "Reader", parentId: "c" }] });
      expect(result.filter((item) => item.code === "semantic-empty-container")).toEqual([]);
    }
    expect(evaluateSemanticQuality({ nodes: [], edges: [], containers: [parent, child] })
      .filter((item) => item.code === "semantic-empty-container").map((item) => item.elementIds)).toEqual([["c"]]);
  });
  it("normalizes text without assuming a business domain", () => {
    const model = normalizeSemanticModel({
      nodes: [{ id: "a", kind: "unknown-domain-object", label: "  样本处理器  ", description: " 处理材料 " }],
      containers: [],
      edges: [],
    });

    expect(model.nodes[0]).toMatchObject({ label: "样本处理器", description: "处理材料" });
  });

  it("reports structural ambiguity rather than domain-specific omissions", () => {
    const diagnostics = evaluateSemanticQuality({
      nodes: [
        { id: "a", kind: "generic", label: "模块1" },
        { id: "b", kind: "generic", label: "结果" },
        { id: "c", kind: "generic", label: "旁路" },
        { id: "d", kind: "generic", label: "归档" },
      ],
      containers: [{ id: "scope", kind: "group", label: "范围" }],
      edges: [
        { id: "e1", kind: "flow", sourceId: "a", targetId: "b", directed: true },
        { id: "e2", kind: "flow", sourceId: "a", targetId: "b", directed: true },
      ],
    });

    expect(diagnostics.map((item) => item.code)).toEqual(expect.arrayContaining([
      "semantic-placeholder-label",
      "semantic-empty-container",
      "semantic-duplicate-relation",
      "semantic-isolated-node",
      "semantic-flat-hierarchy",
    ]));
  });
});
