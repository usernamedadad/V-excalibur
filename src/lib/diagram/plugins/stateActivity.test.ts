import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import type { DiagramSemanticModel } from "../ir/types";
import { compileDiagramLayout } from "../layout/compileLayout";
import { renderExcalidrawProjection } from "../renderers/excalidraw/render";
import { activityDiagramPlugin } from "./activity";
import { stateDiagramPlugin } from "./state";

describe("state diagram plugin", () => {
  it("normalizes transition semantics without flattening ordinary states into ellipses", async () => {
    const document = createDiagramDocument({ id: "order-state", kind: "state", direction: "LR" });
    document.semantic = stateDiagramPlugin.normalize(model([
      { id: "initial", kind: "start", label: "开始" },
      { id: "pending", kind: "state", label: "待处理" },
      { id: "done", kind: "final-state", label: "完成" },
    ], [
      { id: "open", kind: "change", sourceId: "initial", targetId: "pending", directed: true, data: { event: "创建" } },
      { id: "finish", kind: "change", sourceId: "pending", targetId: "done", directed: true, data: { event: "批准", guard: "校验通过", action: "归档" } },
    ]));

    const compiled = await compileDiagramLayout(document, { preferWorker: false });
    const projection = renderExcalidrawProjection(document, compiled.graph);

    expect(document.semantic.edges[1]).toMatchObject({
      kind: "transition",
      label: "批准 [校验通过] / 归档",
    });
    expect(stateDiagramPlugin.validate(document.semantic).filter((item) => item.severity === "warning")).toHaveLength(0);
    expect(projection.elements.find((element) => element.id === "af-pending-shape")?.type).toBe("rectangle");
    expect(projection.elements.find((element) => element.id === "af-initial-shape")?.type).toBe("ellipse");
    expect(projection.elements.find((element) => element.id === "af-done-final-inner"))
      .toMatchObject({ type: "ellipse", customData: { autoflow: { role: "decoration" } } });
    expect(compiled.report.passed).toBe(true);
  });

  it("detects unreachable states and incomplete choices", () => {
    const semantic = model([
      { id: "start", kind: "initial", label: "开始" },
      { id: "choice", kind: "choice", label: "判断" },
      { id: "orphan", kind: "state", label: "不可达" },
    ], [{ id: "next", kind: "transition", sourceId: "start", targetId: "choice", directed: true }]);

    const codes = stateDiagramPlugin.validate(semantic).map((item) => item.code);

    expect(codes).toEqual(expect.arrayContaining(["state-missing-final", "state-incomplete-choice", "state-unreachable"]));
  });
});

describe("activity diagram plugin", () => {
  it("validates a complete decision and merge grammar", async () => {
    const document = createDiagramDocument({ id: "review-activity", kind: "activity", direction: "TD" });
    document.semantic = activityDiagramPlugin.normalize(model([
      { id: "start", kind: "start", label: "开始" },
      { id: "review", kind: "task", label: "审核" },
      { id: "decision", kind: "gateway", label: "通过？" },
      { id: "approve", kind: "action", label: "批准" },
      { id: "reject", kind: "action", label: "退回" },
      { id: "merge", kind: "merge", label: "汇合" },
      { id: "end", kind: "end", label: "结束" },
    ], [
      edge("a", "start", "review"), edge("b", "review", "decision"),
      { ...edge("yes", "decision", "approve"), label: "[是]" },
      { ...edge("no", "decision", "reject"), label: "[否]" },
      edge("c", "approve", "merge"), edge("d", "reject", "merge"), edge("e", "merge", "end"),
    ]));

    const compiled = await compileDiagramLayout(document, { preferWorker: false });
    const projection = renderExcalidrawProjection(document, compiled.graph);

    expect(activityDiagramPlugin.validate(document.semantic)
      .some((item) => item.code.startsWith("activity-"))).toBe(false);
    expect(projection.elements.find((element) => element.id === "af-decision-shape")?.type).toBe("diamond");
    expect(compiled.report.passed).toBe(true);
  });

  it("reports incomplete decision, merge and parallel structures", () => {
    const semantic = model([
      { id: "decision", kind: "decision", label: "判断" },
      { id: "merge", kind: "merge", label: "汇合" },
      { id: "fork", kind: "fork", label: "并行" },
      { id: "join", kind: "join", label: "同步" },
    ], []);

    const codes = activityDiagramPlugin.validate(semantic).map((item) => item.code);

    expect(codes).toEqual(expect.arrayContaining([
      "activity-incomplete-decision",
      "activity-incomplete-merge",
      "activity-incomplete-parallel",
    ]));
  });
});

function model(nodes: DiagramSemanticModel["nodes"], edges: DiagramSemanticModel["edges"]): DiagramSemanticModel {
  return { nodes, edges, containers: [] };
}

function edge(id: string, sourceId: string, targetId: string): DiagramSemanticModel["edges"][number] {
  return { id, kind: "flow", sourceId, targetId, directed: true };
}
