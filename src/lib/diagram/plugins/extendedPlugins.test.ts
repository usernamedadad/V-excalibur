import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import type { DiagramSemanticModel } from "../ir/types";
import { compileDiagramLayout } from "../layout/compileLayout";
import { renderExcalidrawProjection } from "../renderers/excalidraw/render";
import { bpmnPlugin } from "./bpmn";
import { mindmapPlugin } from "./mindmap";
import { networkPlugin } from "./network";
import { organizationPlugin } from "./organization";

describe("strict tree plugins", () => {
  it.each([mindmapPlugin, organizationPlugin])("accepts one-root trees for $kind", (plugin) => {
    const semantic = graph([
      { id: "root", kind: "topic", label: "根" },
      { id: "left", kind: "topic", label: "左" },
      { id: "right", kind: "topic", label: "右" },
    ], [edge("a", "root", "left"), edge("b", "root", "right")]);

    const normalized = plugin.normalize(semantic);
    const kindDiagnostics = plugin.validate(normalized).filter((item) => item.code.startsWith(plugin.kind));

    expect(kindDiagnostics).toHaveLength(0);
    expect(normalized.edges.every((item) => item.kind === "hierarchy" && item.directed)).toBe(true);
  });

  it("rejects cycles and multiple parents without domain assumptions", () => {
    const semantic = graph([
      { id: "a", kind: "topic", label: "A" },
      { id: "b", kind: "topic", label: "B" },
      { id: "c", kind: "topic", label: "C" },
    ], [edge("ab", "a", "b"), edge("cb", "c", "b"), edge("ba", "b", "a")]);

    const codes = mindmapPlugin.validate(semantic).map((item) => item.code);

    expect(codes).toEqual(expect.arrayContaining(["mindmap-multiple-parents", "mindmap-cycle"]));
  });
});

describe("network plugin", () => {
  it("normalizes logical devices and lays out relationship hubs without vendor data", async () => {
    const document = createDiagramDocument({ id: "campus-network", kind: "network", direction: "LR" });
    document.semantic = networkPlugin.normalize(graph([
      { id: "gateway", kind: "router", label: "边界路由" },
      { id: "core", kind: "switch", label: "核心交换" },
      { id: "db", kind: "db", label: "业务数据库" },
      { id: "app", kind: "host", label: "应用主机" },
    ], [
      edge("one", "gateway", "core", "ethernet"),
      edge("two", "core", "db", "connection"),
      edge("three", "core", "app", "connection"),
    ]));

    const compiled = await compileDiagramLayout(document, { preferWorker: false });

    expect(document.semantic.nodes.find((node) => node.id === "db")?.kind).toBe("database");
    expect(document.semantic.nodes.find((node) => node.id === "app")?.kind).toBe("server");
    expect(compiled.graph.primaryBackbone[0]).toBe("core");
    expect(compiled.report.passed).toBe(true);
  });
});

describe("basic editable BPMN plugin", () => {
  it("preserves pools, lanes, events, tasks and gateways as native elements", async () => {
    const document = createDiagramDocument({ id: "approval-bpmn", kind: "bpmn", direction: "LR" });
    document.semantic = bpmnPlugin.normalize({
      containers: [
        { id: "pool", kind: "pool", label: "审批流程" },
        { id: "requester", kind: "lane", label: "申请人", parentId: "pool" },
        { id: "reviewer", kind: "lane", label: "审核人", parentId: "pool" },
      ],
      nodes: [
        { id: "start", kind: "start", label: "提交", parentId: "requester" },
        { id: "review", kind: "user-task", label: "审核", parentId: "reviewer" },
        { id: "gateway", kind: "exclusive", label: "通过？", parentId: "reviewer" },
        { id: "approved", kind: "end", label: "通过", parentId: "reviewer" },
        { id: "rework", kind: "task", label: "补充材料", parentId: "requester" },
      ],
      edges: [
        edge("a", "start", "review"), edge("b", "review", "gateway"),
        { ...edge("yes", "gateway", "approved"), label: "是" },
        { ...edge("no", "gateway", "rework"), label: "否" },
      ],
    });

    const compiled = await compileDiagramLayout(document, { preferWorker: false });
    const excalidraw = renderExcalidrawProjection(document, compiled.graph);

    expect(bpmnPlugin.validate(document.semantic).filter((item) => item.code.startsWith("bpmn-"))).toHaveLength(0);
    expect(document.semantic.containers.map((container) => container.kind)).toEqual(["pool", "lane", "lane"]);
    expect(excalidraw.elements.find((element) => element.id === "af-start-shape")?.type).toBe("ellipse");
    expect(excalidraw.elements.find((element) => element.id === "af-gateway-shape")?.type).toBe("diamond");
    expect(excalidraw.elements.some((element) => element.type === "image")).toBe(false);
    expect(compiled.report.passed).toBe(true);
  });
});

function graph(nodes: DiagramSemanticModel["nodes"], edges: DiagramSemanticModel["edges"]): DiagramSemanticModel {
  return { nodes, edges, containers: [] };
}

function edge(id: string, sourceId: string, targetId: string, kind = "relation"): DiagramSemanticModel["edges"][number] {
  return { id, kind, sourceId, targetId, directed: true };
}
