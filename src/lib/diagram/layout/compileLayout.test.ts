import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { compileDiagramLayout } from "./compileLayout";

describe("compileDiagramLayout", () => {
  it("lays out nested architecture boundaries with cross-container edges", async () => {
    const document = createDiagramDocument({ id: "architecture", kind: "architecture", direction: "LR" });
    document.semantic.containers = [
      { id: "client_zone", kind: "zone", label: "客户端" },
      { id: "service_zone", kind: "zone", label: "服务端" },
    ];
    document.semantic.nodes = [
      { id: "web", kind: "client", label: "Web 应用", parentId: "client_zone" },
      { id: "gateway", kind: "gateway", label: "API 网关", parentId: "service_zone" },
      { id: "auth", kind: "service", label: "认证服务", parentId: "service_zone" },
      { id: "database", kind: "database", label: "用户数据库", parentId: "service_zone" },
    ];
    document.semantic.edges = [
      { id: "request", kind: "https", sourceId: "web", targetId: "gateway", directed: true },
      { id: "authenticate", kind: "request", sourceId: "gateway", targetId: "auth", directed: true },
      { id: "query", kind: "sql", sourceId: "auth", targetId: "database", directed: true },
    ];

    const result = await compileDiagramLayout(document, { preferWorker: false });

    expect(result.report.passed).toBe(true);
    expect(result.graph.containers.every((container) => container.width >= 260)).toBe(true);
    expect(result.graph.edges.every((edge) => edge.points.length >= 2)).toBe(true);
  });

  it("meets hard geometry gates for an editable ER model", async () => {
    const document = createDiagramDocument({ id: "commerce-er", kind: "er", direction: "LR" });
    const entities = ["customer", "address", "order", "order_item", "product", "category", "payment", "shipment"];
    document.semantic.nodes = entities.map((id) => ({
      id,
      kind: "entity",
      label: id.replace("_", " "),
      data: { fields: [
        { name: "id", type: "UUID", primaryKey: true },
        { name: `${id}_name`, type: "varchar" },
      ] },
    }));
    const relations = [
      ["customer", "address"], ["customer", "order"], ["order", "order_item"],
      ["product", "order_item"], ["category", "product"], ["order", "payment"],
      ["order", "shipment"], ["address", "shipment"],
    ];
    document.semantic.edges = relations.map(([sourceId, targetId], index) => ({
      id: `relation_${index}`,
      kind: "one-to-many",
      sourceId,
      targetId,
      label: "1 : N",
      directed: false,
    }));

    const result = await compileDiagramLayout(document, { preferWorker: false });

    expect(result.report.metrics).toMatchObject({
      nodeOverlapCount: 0,
      edgeThroughNodeCount: 0,
      invalidEndpointCount: 0,
      textOverflowCount: 0,
    });
    expect(result.report.passed).toBe(true);
  });

  it("consumes diagram plugin layout hints during compilation", async () => {
    const document = createDiagramDocument({ id: "generic-process", kind: "flowchart", direction: "LR" });
    document.semantic.nodes = [
      { id: "start", kind: "event", label: "开始", importance: "primary" },
      { id: "work", kind: "task", label: "处理", importance: "primary" },
      { id: "finish", kind: "event", label: "结束", importance: "primary" },
    ];
    document.semantic.edges = [
      { id: "a", kind: "flow", sourceId: "start", targetId: "work", directed: true, importance: "primary" },
      { id: "b", kind: "flow", sourceId: "work", targetId: "finish", directed: true, importance: "primary" },
    ];

    const result = await compileDiagramLayout(document, { preferWorker: false });

    expect(result.graph.primaryBackbone).toEqual(["start", "work", "finish"]);
    expect(result.graph.metadata.layoutStrategy).toBe("flowchart");
    expect(result.graph.edges.every((edge) => edge.routingPriority === 200)).toBe(true);
    expect(result.report.passed).toBe(true);
  });
});
