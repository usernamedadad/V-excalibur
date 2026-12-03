import { describe, expect, it } from "vitest";
import type { DiagramSemanticModel } from "../ir/types";
import { architecturePlugin } from "./architecture";
import { dataPipelinePlugin } from "./dataPipeline";
import { flowchartPlugin } from "./flowchart";
import { swimlanePlugin } from "./swimlane";
import { mindmapPlugin } from "./mindmap";

describe("domain-neutral structural plugins", () => {
  it("counts hierarchy containers as tree members without hiding multiple parents or cycles", () => {
    const model: DiagramSemanticModel = {
      nodes: [{ id: "root", kind: "root", label: "主题" }, { id: "item", kind: "topic", label: "知识点", parentId: "group" }],
      containers: [{ id: "group", kind: "domain", label: "领域" }],
      edges: [{ id: "rg", kind: "hierarchy", sourceId: "root", targetId: "group", directed: true },
        { id: "gi", kind: "hierarchy", sourceId: "group", targetId: "item", directed: true }],
    };
    expect(mindmapPlugin.validate(model).filter(d => d.code.startsWith("mindmap-"))).toEqual([]);
    model.edges.push({ id: "ig", kind: "hierarchy", sourceId: "item", targetId: "group", directed: true });
    expect(mindmapPlugin.validate(model).map(d => d.code)).toEqual(expect.arrayContaining(["mindmap-cycle", "mindmap-multiple-parents"]));
  });
  it("checks branching grammar without knowing the business topic", () => {
    const model = semantic([
      { id: "start", kind: "event", label: "收到样本" },
      { id: "check", kind: "decision", label: "质量合格？" },
    ], [{ id: "e", kind: "flow", sourceId: "start", targetId: "check", directed: true }]);

    expect(flowchartPlugin.validate(model).map((item) => item.code)).toContain("flowchart-incomplete-branch");
  });

  it("checks responsibility assignment in any swimlane domain", () => {
    const model = semantic([{ id: "task", kind: "task", label: "复核材料" }], []);

    expect(swimlanePlugin.validate(model).map((item) => item.code)).toEqual(expect.arrayContaining([
      "swimlane-missing-lanes",
      "swimlane-unassigned-node",
    ]));
  });

  it("checks architecture boundaries and unmarked pipeline cycles", () => {
    const architecture = semantic(
      Array.from({ length: 6 }, (_, index) => ({ id: `n${index}`, kind: "component", label: `组件 ${index}` })),
      [],
    );
    const pipeline = semantic([
      { id: "a", kind: "stage", label: "采集" },
      { id: "b", kind: "stage", label: "处理" },
    ], [
      { id: "ab", kind: "flow", sourceId: "a", targetId: "b", directed: true },
      { id: "ba", kind: "flow", sourceId: "b", targetId: "a", directed: true },
    ]);

    expect(architecturePlugin.validate(architecture).map((item) => item.code)).toContain("architecture-flat-boundaries");
    expect(dataPipelinePlugin.validate(pipeline).map((item) => item.code)).toContain("data-pipeline-cycle");
  });

  it("derives a stable primary backbone and prioritizes its edges", () => {
    const model = semantic([
      { id: "start", kind: "event", label: "开始", importance: "primary" },
      { id: "main", kind: "task", label: "主要处理", importance: "primary" },
      { id: "side", kind: "task", label: "辅助记录", importance: "supporting" },
      { id: "done", kind: "event", label: "完成", importance: "primary" },
    ], [
      { id: "main_1", kind: "flow", sourceId: "start", targetId: "main", directed: true, importance: "primary" },
      { id: "main_2", kind: "flow", sourceId: "main", targetId: "done", directed: true, importance: "primary" },
      { id: "side_1", kind: "audit", sourceId: "start", targetId: "side", directed: true, importance: "supporting" },
    ]);

    const hints = flowchartPlugin.buildLayoutGraph(model);

    expect(hints.primaryBackbone).toEqual(["start", "main", "done"]);
    expect(hints.edges.find((edge) => edge.id === "main_1")?.routingPriority)
      .toBeGreaterThan(hints.edges.find((edge) => edge.id === "side_1")?.routingPriority || 0);
    expect(hints.children.find((child) => child.id === "done")?.rank).toBe(2);
  });

  it("keeps lane assignment as layout grammar instead of domain knowledge", () => {
    const model: DiagramSemanticModel = {
      containers: [
        { id: "lane_a", kind: "lane", label: "职责 A" },
        { id: "lane_b", kind: "lane", label: "职责 B" },
      ],
      nodes: [
        { id: "a", kind: "task", label: "处理 A", parentId: "lane_a" },
        { id: "b", kind: "task", label: "处理 B", parentId: "lane_b" },
      ],
      edges: [{ id: "ab", kind: "handoff", sourceId: "a", targetId: "b", directed: true }],
    };

    const hints = swimlanePlugin.buildLayoutGraph(model);

    expect(hints.children.find((child) => child.id === "a")?.laneId).toBe("lane_a");
    expect(hints.children.find((child) => child.id === "b")?.laneId).toBe("lane_b");
  });
});

function semantic(
  nodes: DiagramSemanticModel["nodes"],
  edges: DiagramSemanticModel["edges"],
): DiagramSemanticModel {
  return { nodes, edges, containers: [] };
}
