import { describe, expect, it } from "vitest";
import { qualityRegressionCases } from "../fixtures/qualityRegressionCases";
import { createDiagramDocument } from "../ir/factory";
import { diagramPluginRegistry } from "../plugins/registry";
import type { LayoutGraphInput } from "../plugins/types";
import { buildCompositionPlan } from "./buildCompositionPlan";
import { compositionPlanToLayoutGraphInput } from "./toLayoutGraphInput";
import { assertCompositionPlan, validateCompositionPlan } from "./validateCompositionPlan";

describe("CompositionPlan", () => {
  it("builds deterministic plans with complete semantic coverage", () => {
    const item = qualityRegressionCases.find((candidate) => candidate.id === "rag-complete")!;
    const hints = diagramPluginRegistry.get(item.document.kind).buildLayoutGraph(item.document.semantic);
    const first = buildCompositionPlan(item.document, hints);
    const second = buildCompositionPlan(item.document, hints);
    const semanticIds = [
      ...item.document.semantic.containers.map((container) => container.id),
      ...item.document.semantic.nodes.map((node) => node.id),
    ].sort();

    expect(first).toEqual(second);
    expect(first.id).toBe("quality-rag:composition:0");
    expect(first.placements.map((placement) => placement.sourceId).sort()).toEqual(semanticIds);
    expect([...first.readingOrder].sort()).toEqual(semanticIds);
    expect(first.modules.map((module) => module.sourceId)).toEqual(["offline", "online", "shared"]);
    expect(first.rootElementIds).toEqual(expect.arrayContaining(["offline", "online", "shared"]));
    expect(validateCompositionPlan(first, item.document)).toEqual([]);
  });

  it("keeps the primary path continuous and classifies routing intent", () => {
    const item = qualityRegressionCases.find((candidate) => candidate.id === "medical-triage")!;
    const hints = diagramPluginRegistry.get(item.document.kind).buildLayoutGraph(item.document.semantic);
    const plan = buildCompositionPlan(item.document, hints);

    for (let index = 1; index < plan.primaryPath.length; index += 1) {
      const sourceId = plan.primaryPath[index - 1];
      const targetId = plan.primaryPath[index];
      expect(item.document.semantic.edges.some((edge) =>
        edge.sourceId === sourceId && edge.targetId === targetId), `${sourceId} -> ${targetId}`).toBe(true);
    }
    const primaryRelations = plan.relations.filter((relation) => relation.role === "primary");
    expect(primaryRelations.length).toBe(Math.max(0, plan.primaryPath.length - 1));
    expect(primaryRelations.every((relation) => relation.channelIntent === "main")).toBe(true);
  });

  it("adapts plugin intent without losing layout priorities", () => {
    const document = createDiagramDocument({ id: "composition-adapter", kind: "swimlane", direction: "LR" });
    document.semantic.containers = [
      { id: "product", kind: "lane", label: "产品" },
      { id: "engineering", kind: "lane", label: "研发" },
    ];
    document.semantic.nodes = [
      { id: "request", kind: "task", label: "提出需求", parentId: "product" },
      { id: "build", kind: "task", label: "实现", parentId: "engineering" },
    ];
    document.semantic.edges = [
      { id: "handoff", kind: "flow", sourceId: "request", targetId: "build", directed: true },
    ];
    const hints = diagramPluginRegistry.get(document.kind).buildLayoutGraph(document.semantic);
    const plan = buildCompositionPlan(document, hints);
    const adapted = compositionPlanToLayoutGraphInput(plan);

    expect(adapted.children.find((item) => item.id === "request")?.laneId).toBe("product");
    expect(adapted.children.find((item) => item.id === "build")?.laneId).toBe("engineering");
    expect(adapted.edges[0].routingPriority).toBe(hints.edges[0].routingPriority);
    expect(plan.relations[0].channelIntent).toBe("cross-module");
    expect(adapted.horizontalGap).toBe(plan.spacing.horizontal);
  });

  it("preserves explicit feedback semantics when cycles flatten node ranks", () => {
    const document = createDiagramDocument({ id: "feedback-cycle", kind: "architecture", direction: "LR" });
    document.semantic.nodes = [
      { id: "build", kind: "process", label: "Build" },
      { id: "deploy", kind: "process", label: "Deploy" },
      { id: "observe", kind: "process", label: "Observe" },
    ];
    document.semantic.edges = [
      { id: "forward-a", kind: "flow", sourceId: "build", targetId: "deploy", directed: true },
      { id: "forward-b", kind: "flow", sourceId: "deploy", targetId: "observe", directed: true },
      { id: "feedback", kind: "feedback", sourceId: "observe", targetId: "build", directed: true },
    ];
    const hints = diagramPluginRegistry.get(document.kind).buildLayoutGraph(document.semantic);

    const plan = buildCompositionPlan(document, hints);

    expect(plan.relations.find((relation) => relation.sourceId === "feedback")?.channelIntent)
      .toBe("feedback");
  });

  it("validates every saved quality baseline and rejects incomplete plans", () => {
    for (const item of qualityRegressionCases) {
      const hints = diagramPluginRegistry.get(item.document.kind).buildLayoutGraph(item.document.semantic);
      const plan = buildCompositionPlan(item.document, hints);
      expect(() => assertCompositionPlan(plan, item.document), item.id).not.toThrow();
    }

    const item = qualityRegressionCases[0];
    const hints = diagramPluginRegistry.get(item.document.kind).buildLayoutGraph(item.document.semantic);
    const incomplete = buildCompositionPlan(item.document, hints);
    incomplete.readingOrder = incomplete.readingOrder.slice(1);
    expect(validateCompositionPlan(incomplete, item.document).map((issue) => issue.code))
      .toContain("reading-order-coverage");
    expect(() => assertCompositionPlan(incomplete, item.document)).toThrow("CompositionPlan 校验失败");
  });

  it("round-trips every plugin hint field while separating semantic and layout intent", () => {
    const document = createDiagramDocument({ id: "hint-round-trip", kind: "class", direction: "TD" });
    document.semantic.nodes = [
      { id: "base", kind: "class", label: "Base" },
      { id: "child", kind: "class", label: "Child" },
    ];
    document.semantic.edges = [
      { id: "inherits", kind: "inheritance", sourceId: "child", targetId: "base", directed: true },
    ];
    const hints: LayoutGraphInput = {
      id: "plugin-layout-root",
      children: [
        { id: "base", width: 240, height: 160, rank: 0, order: 2, backboneIndex: 0 },
        { id: "child", width: 220, height: 140, rank: 1, order: 3, laneId: "classes", backboneIndex: 1 },
      ],
      edges: [{
        id: "inherits",
        sourceId: "base",
        targetId: "child",
        routingPriority: 210,
      }],
      primaryBackbone: ["base", "child"],
      horizontalGap: 140,
      verticalGap: 150,
    };
    const plan = buildCompositionPlan(document, hints);
    const adapted = compositionPlanToLayoutGraphInput(plan);

    expect(plan.primaryPath).toEqual(["base", "child"]);
    expect(plan.layoutBackbone).toEqual(hints.primaryBackbone);
    expect(adapted).toEqual(hints);
    expect(validateCompositionPlan(plan, document)).toEqual([]);
  });

  it("rejects stale identity and invalid numeric intent", () => {
    const item = qualityRegressionCases[0];
    const hints = diagramPluginRegistry.get(item.document.kind).buildLayoutGraph(item.document.semantic);
    const invalid = buildCompositionPlan(item.document, hints);
    invalid.documentId = "other-document";
    invalid.spacing.horizontal = Number.NaN;
    invalid.placements[0].order = -1;
    const codes = validateCompositionPlan(invalid, item.document).map((issue) => issue.code);

    expect(codes).toEqual(expect.arrayContaining([
      "document-id-mismatch",
      "invalid-spacing",
      "invalid-placement-order",
    ]));
  });
});
