import { describe, expect, it } from "vitest";
import { analyzeIntentRules } from "./intentRules";
import { DiagramPlanParseError, parseDiagramPlan, planToDiagramDocument } from "./parsePlan";

const rawPlan = JSON.stringify({
  title: "RAG 工作原理",
  kind: "architecture",
  direction: "LR",
  detailLevel: "standard",
  confidence: 0.92,
  nodes: [
    { id: "query", kind: "input", label: "用户问题" },
    { id: "retriever", kind: "service", label: "检索器" },
  ],
  containers: [],
  edges: [{ id: "query_to_retriever", kind: "request", sourceId: "query", targetId: "retriever", directed: true }],
  assumptions: [],
});

describe("parseDiagramPlan", () => {
  it("preserves model local directions and side placement under an explicit global direction", () => {
    const value = JSON.parse(rawPlan);
    value.containers = [{ id: "main", kind: "group", label: "主区" }, { id: "support", kind: "group", label: "支撑区" }];
    value.nodes[0].parentId = "main";
    value.nodes[1].parentId = "support";
    value.moduleLayout = { arrangement: "flow", regions: [{ sourceId: "main", direction: "LR" },
      { sourceId: "support", direction: "TD", placement: { relativeTo: "main", side: "right" } }] };
    const document = planToDiagramDocument(parseDiagramPlan(JSON.stringify(value)), analyzeIntentRules("纵向画一个架构图"));
    expect(document.intent.moduleLayout!.regions).toEqual(value.moduleLayout.regions);
    expect(document.constraints.direction).toBe("TD");
  });
  it("accepts a redundant tree parent only with its existing unambiguous hierarchy edge", () => {
    const value = JSON.parse(rawPlan);
    value.kind = "mindmap";
    value.nodes[1].parentId = "query";
    value.edges[0].kind = "hierarchy";
    const plan = parseDiagramPlan(JSON.stringify(value));
    expect(plan.nodes[1]).not.toHaveProperty("parentId");
    expect(plan.edges).toEqual(value.edges);
    expect(planToDiagramDocument(plan, analyzeIntentRules("画思维导图")).semantic.nodes).toHaveLength(2);
    value.nodes[1].parentId = "missing";
    expect(() => parseDiagramPlan(JSON.stringify(value))).toThrow(DiagramPlanParseError);
    value.nodes[1].parentId = "query";
    value.edges[0].kind = "call";
    expect(() => parseDiagramPlan(JSON.stringify(value))).toThrow(DiagramPlanParseError);
    value.edges[0].kind = "hierarchy";
    value.edges.push({ ...value.edges[0], id: "duplicate" });
    expect(() => parseDiagramPlan(JSON.stringify(value))).toThrow(DiagramPlanParseError);
  });
  it("uses model direction independently of an explicitly named diagram kind", () => {
    const plan = parseDiagramPlan(rawPlan);
    const document = planToDiagramDocument(plan, analyzeIntentRules("画一个 RAG 架构图"));
    expect(document.kind).toBe("architecture");
    expect(document.constraints.direction).toBe("LR");
    expect(document.intent.direction).toBe(plan.direction);
  });

  it("preserves a direction explicitly requested in natural language", () => {
    const document = planToDiagramDocument(parseDiagramPlan(rawPlan), analyzeIntentRules("从下到上画一个 RAG 架构图"));
    expect(document.constraints.direction).toBe("BT");
  });

  it("treats only an explicit null optional parent as absent containment", () => {
    const value = JSON.parse(rawPlan);
    value.nodes[0].parentId = null;
    value.containers = [{ id: "scope", kind: "group", label: "Scope", parentId: null }];
    const parsed = parseDiagramPlan(JSON.stringify(value));
    expect(parsed.nodes[0]).not.toHaveProperty("parentId");
    expect(parsed.containers[0]).not.toHaveProperty("parentId");
    expect(parsed.edges).toEqual(value.edges);
    value.nodes[0].parentId = "retriever";
    expect(() => parseDiagramPlan(JSON.stringify(value))).toThrow(DiagramPlanParseError);
    value.nodes[0].parentId = "";
    expect(() => parseDiagramPlan(JSON.stringify(value))).toThrow(DiagramPlanParseError);
  });
  it("parses fenced JSON and builds a valid document", () => {
    const plan = parseDiagramPlan(`\`\`\`json\n${rawPlan}\n\`\`\``);
    const document = planToDiagramDocument(plan, analyzeIntentRules("画一个 RAG 架构图"), [], "2026-09-14T00:00:00.000Z");

    expect(document.kind).toBe("architecture");
    expect(document.semantic.nodes).toHaveLength(2);
  });

  it("rejects model-provided geometry instead of trusting coordinates", () => {
    const withCoordinates = JSON.parse(rawPlan);
    withCoordinates.nodes[0].x = 120;

    expect(() => parseDiagramPlan(JSON.stringify(withCoordinates))).toThrow(DiagramPlanParseError);
  });

  it("moves a container description into canonical data without regenerating relationships", () => {
    const value = JSON.parse(rawPlan);
    value.containers = [{ id: "host", kind: "host", label: "Compute host", description: "Runs the retriever" }];
    value.nodes[1].parentId = "host";
    value.edges.push({ id: "deploy", kind: "deployment", sourceId: "retriever", targetId: "host", directed: true });
    const plan = parseDiagramPlan(JSON.stringify(value));
    expect(plan.containers[0]).toEqual({ id: "host", kind: "host", label: "Compute host",
      data: { description: "Runs the retriever" } });
    expect(plan.edges.map((edge) => edge.id)).toEqual(["query_to_retriever", "deploy"]);
  });

  it("rejects conflicting or unrelated container fields", () => {
    const conflict = JSON.parse(rawPlan);
    conflict.containers = [{ id: "host", kind: "host", label: "Host", description: "A", data: { description: "B" } }];
    expect(() => parseDiagramPlan(JSON.stringify(conflict))).toThrow(/说明字段存在冲突/);
    const unrelated = JSON.parse(rawPlan);
    unrelated.containers = [{ id: "host", kind: "host", label: "Host", color: "blue" }];
    expect(() => parseDiagramPlan(JSON.stringify(unrelated))).toThrow(/Diagram IR/);
  });

  it("preserves an explicitly selected diagram kind", () => {
    const document = planToDiagramDocument(
      parseDiagramPlan(rawPlan),
      analyzeIntentRules("用流程图展示 RAG 工作原理"),
    );

    expect(document.kind).toBe("flowchart");
    expect(document.intent.userSelectedKind).toBe(true);
  });

  it("rejects dangling semantic edges", () => {
    const invalid = JSON.parse(rawPlan);
    invalid.edges[0].targetId = "missing";

    expect(() => parseDiagramPlan(JSON.stringify(invalid))).toThrow(/Diagram IR/);
  });

  it("repairs a response truncated only at closing delimiters", () => {
    const truncated = rawPlan.slice(0, -2);

    expect(parseDiagramPlan(truncated).title).toBe("RAG 工作原理");
  });

  it("does not invent content for a response truncated inside a string", () => {
    const truncated = rawPlan.slice(0, rawPlan.indexOf("检索器") + 2);

    expect(() => parseDiagramPlan(truncated)).toThrow(DiagramPlanParseError);
  });
});
