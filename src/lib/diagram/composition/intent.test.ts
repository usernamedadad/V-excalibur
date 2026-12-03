import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { parseDiagramDocument } from "../ir/schema";
import { analyzeIntentRules } from "../planning/intentRules";
import { parseDiagramPlan, planToDiagramDocument } from "../planning/parsePlan";
import { diagramPluginRegistry } from "../plugins/registry";
import { buildLayoutGraph } from "../layout/buildLayoutGraph";
import { applyCompositionPlan } from "./applyCompositionPlan";
import { buildCompositionPlan } from "./buildCompositionPlan";
import { validateCompositionPlan } from "./validateCompositionPlan";
import { explicitCompositionIntent } from "./intent";

describe("relative composition contract", () => {
  it.each([
    "中心是植物，周围分为根、茎、叶",
    "A central research topic with questions arranged around it",
  ])("retains explicit spatial intent despite a stale UI direction: %s", prompt => {
    const intent = analyzeIntentRules(prompt, { direction: "TD" });
    expect(intent.composition).toEqual({ family: "hub-spoke", source: "user" });
  });

  it.each(["中心是植物，不要放射式排列", "不要中心周围布局", "画一个中心服务的请求流程",
    "Show the central topic but not a radial composition"])("does not impose a hub on %s", prompt => {
    expect(explicitCompositionIntent(prompt)).toBeUndefined();
  });

  it("merges model anchor into user-authoritative intent and persists it through composition", () => {
    const intent = analyzeIntentRules("头脑风暴，中心是研究主题，周围分组", { direction: "TD" });
    const plan = parseDiagramPlan(JSON.stringify({ title: "Research", kind: "mindmap", direction: "TD",
      detailLevel: "standard", confidence: 0.9, composition: { family: "hub-spoke", anchorId: "root" },
      nodes: [{ id: "root", kind: "topic", label: "Research" }], edges: [], containers: [], assumptions: [] }));
    const document = parseDiagramDocument(JSON.parse(JSON.stringify(planToDiagramDocument(plan, intent))));
    expect(document.intent.composition).toEqual({ family: "hub-spoke", source: "user", anchorId: "root" });
    const hints = diagramPluginRegistry.get(document.kind).buildLayoutGraph(document.semantic);
    const composition = buildCompositionPlan(document, hints);
    expect(validateCompositionPlan(composition, document)).toEqual([]);
    const graph = applyCompositionPlan(buildLayoutGraph(document), composition);
    expect(graph.metadata.composition).toEqual(document.intent.composition);
    // Metadata must survive simultaneous legacy layout-family hints.
    expect(applyCompositionPlan(graph, { ...composition, layoutFamily: "time-lanes" }).metadata)
      .toMatchObject({ composition: document.intent.composition, layoutFamily: "time-lanes" });
    expect(validateCompositionPlan({ ...composition, intent: undefined }, document))
      .toEqual(expect.arrayContaining([expect.objectContaining({ code: "composition-intent-mismatch" })]));
  });

  it("accepts legacy documents but rejects dangling center references", () => {
    const document = createDiagramDocument({ kind: "mindmap" });
    expect(parseDiagramDocument(document).intent).not.toHaveProperty("composition");
    document.intent.composition = { family: "hub-spoke", anchorId: "absent", source: "model" };
    expect(() => parseDiagramDocument(document)).toThrow(/构图中心/);
  });

  it("rejects model-provided paths and invalid anchors", () => {
    const base = { title: "Map", kind: "mindmap", direction: "TD", detailLevel: "standard", confidence: 1,
      nodes: [{ id: "root", kind: "topic", label: "Root" }], containers: [], edges: [], assumptions: [] };
    expect(() => parseDiagramPlan(JSON.stringify({ ...base, composition: { family: "hub-spoke", anchorId: "missing" } })))
      .toThrow(/Diagram IR/);
    expect(() => parseDiagramPlan(JSON.stringify({ ...base, composition: { family: "hub-spoke", x: 300 } })))
      .toThrow(/Diagram IR/);
  });
});
