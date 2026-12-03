import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../../ir/factory";
import type { DiagramSemanticModel } from "../../ir/types";
import { compileDiagramLayout } from "../../layout/compileLayout";
import { buildSequenceGuides } from "../../layout/sequenceGuides";
import { renderExcalidrawProjection } from "../../renderers/excalidraw/render";
import { sequenceDiagramPlugin } from ".";

describe("sequenceDiagramPlugin", () => {
  it("normalizes message kinds and assigns stable missing order", () => {
    const model = sequence([
      { id: "user", kind: "actor", label: "User" },
      { id: "api", kind: "service", label: "API" },
    ], [
      { id: "reply", kind: "response", sourceId: "api", targetId: "user", directed: true, data: { order: 2 } },
      { id: "request", kind: "request", sourceId: "user", targetId: "api", directed: true },
    ]);

    const normalized = sequenceDiagramPlugin.normalize(model);

    expect(normalized.edges.map((edge) => edge.id)).toEqual(["request", "reply"]);
    expect(normalized.edges.map((edge) => edge.kind)).toEqual(["call", "return"]);
    expect(normalized.edges.map((edge) => edge.data?.order)).toEqual([1, 2]);
    expect(sequenceDiagramPlugin.validate(normalized).map((item) => item.code)).not.toContain("sequence-invalid-order");
  });

  it("reports unmatched returns and invalid message order", () => {
    const model = sequence([
      { id: "a", kind: "participant", label: "A" },
      { id: "b", kind: "participant", label: "B" },
    ], [{ id: "return", kind: "return", sourceId: "b", targetId: "a", directed: true }]);

    const codes = sequenceDiagramPlugin.validate(model).map((item) => item.code);

    expect(codes).toEqual(expect.arrayContaining(["sequence-invalid-order", "sequence-unmatched-return"]));
  });

  it("uses a dedicated timeline layout and native editable guides", async () => {
    const document = createDiagramDocument({ id: "checkout-sequence", kind: "sequence", direction: "TD" });
    document.semantic = sequenceDiagramPlugin.normalize(sequence([
      { id: "customer", kind: "actor", label: "客户", data: { order: 1 } },
      { id: "checkout", kind: "participant", label: "结算服务", data: { order: 2 } },
      { id: "payment", kind: "participant", label: "支付服务", data: { order: 3 } },
    ], [
      { id: "submit", kind: "call", sourceId: "customer", targetId: "checkout", label: "提交订单", directed: true, data: { order: 1 } },
      { id: "pay", kind: "call", sourceId: "checkout", targetId: "payment", label: "发起支付", directed: true, data: { order: 2 } },
      { id: "paid", kind: "return", sourceId: "payment", targetId: "checkout", label: "支付结果", directed: true, data: { order: 3 } },
      { id: "done", kind: "return", sourceId: "checkout", targetId: "customer", label: "订单结果", directed: true, data: { order: 4 } },
    ]));

    const compiled = await compileDiagramLayout(document, { preferWorker: false });
    const messages = [...compiled.graph.edges].sort((left, right) => left.points[0].y - right.points[0].y);
    const guides = buildSequenceGuides(compiled.graph);
    const excalidraw = renderExcalidrawProjection(document, compiled.graph);

    expect(compiled.graph.metadata).toMatchObject({ engine: "specialized", engineVersion: "sequence-v1" });
    expect(compiled.graph.nodes.every((node) => node.y === 40)).toBe(true);
    expect(messages.map((edge) => edge.id)).toEqual(["submit", "pay", "paid", "done"]);
    expect(guides.filter((guide) => guide.kind === "lifeline")).toHaveLength(3);
    expect(guides.filter((guide) => guide.kind === "activation")).toHaveLength(2);
    expect(compiled.report.passed).toBe(true);
    expect(excalidraw.elements.filter((element) =>
      (element.customData as { autoflow?: { role?: string } }).autoflow?.role === "decoration"
      && !String(element.id).endsWith("-label-backing")).length).toBe(5);
    expect(excalidraw.elements.filter(element => String(element.id).endsWith("-label-backing"))).toHaveLength(4);
    expect(excalidraw.elements.find((element) => element.id === "af-customer-lifeline-guide")?.groupIds)
      .toEqual(["af-customer-group"]);
    expect(excalidraw.elements.find((element) => element.id === "af-submit-activation-guide")?.groupIds)
      .toBeUndefined();
    expect(excalidraw.elements.find((element) => element.id === "af-submit-edge")).not.toHaveProperty("start");
    expect(excalidraw.elements.find((element) => element.id === "af-submit-edge")).not.toHaveProperty("end");
    expect(excalidraw.elements.some((element) => element.type === "image")).toBe(false);
  });
});

function sequence(
  nodes: DiagramSemanticModel["nodes"],
  edges: DiagramSemanticModel["edges"],
): DiagramSemanticModel {
  return { nodes, edges, containers: [] };
}
