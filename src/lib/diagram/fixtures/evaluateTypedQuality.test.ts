import { beforeAll, describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import type { DiagramDocument, SemanticEdge } from "../ir/types";
import { compileDiagramLayout } from "../layout/compileLayout";
import type { GenerationFixture } from "./types";
import { evaluateTypedQuality } from "./evaluateTypedQuality";
import type { TypedQualityCriteria } from "./typedQualityCriteria";

type CoreKind = "class" | "er" | "sequence" | "mindmap" | "network";
const kinds: CoreKind[] = ["class", "er", "sequence", "mindmap", "network"];
const compiled = new Map<CoreKind, Awaited<ReturnType<typeof compileDiagramLayout>>>();

function edge(id: string, sourceId: string, targetId: string, kind: string, directed = true): SemanticEdge {
  return { id, sourceId, targetId, kind, directed };
}

function documentFor(kind: CoreKind): DiagramDocument {
  const document = createDiagramDocument({ id: `quality-${kind}`, kind });
  document.semantic.nodes = ["Alpha", "Beta"].map((id) => ({ id, label: id, kind: "process", importance: "primary" }));
  document.semantic.edges = [edge("ab", "Alpha", "Beta", "flow")];
  if (kind === "class") {
    document.semantic.nodes.forEach((node, index) => {
      node.kind = index ? "interface" : "class";
      node.data = { methods: [{ name: "execute", returnType: "void", parameters: [] }] };
    });
    document.semantic.edges[0].kind = "realization";
  }
  if (kind === "er") {
    document.semantic.nodes.forEach((node) => {
      node.kind = "entity";
      node.data = { fields: [{ name: "id", type: "int", primaryKey: true }, { name: "owner", type: "int", foreignKey: true }] };
    });
    document.semantic.edges = [{ ...edge("ab", "Alpha", "Beta", "relationship", false),
      data: { sourceCardinality: "1", targetCardinality: "0..*" } }];
  }
  if (kind === "sequence") {
    document.semantic.nodes.forEach((node) => { node.kind = "participant"; });
    document.semantic.edges = [
      { ...edge("ab", "Alpha", "Beta", "call"), data: { order: 1 } },
      { ...edge("ba", "Beta", "Alpha", "return"), data: { order: 2 } },
    ];
  }
  if (kind === "mindmap") document.semantic.edges[0].kind = "hierarchy";
  if (kind === "network") {
    document.semantic.nodes.forEach((node) => { node.kind = "switch"; node.parentId = "zone"; });
    document.semantic.containers = [{ id: "zone", label: "Secure Zone", kind: "boundary" }];
    document.semantic.edges[0].kind = "network-link";
  }
  return document;
}

function fixtureFor(kind: CoreKind): GenerationFixture {
  return { id: `neutral-${kind}`, kind, locale: "en", prompt: "A neutral structural regression",
    requiredConcepts: ["Alpha", "Beta"], requiredRelations: [["Alpha", "Beta"]],
    conceptMatchMode: "labels", relationMaxHops: 1, maxNodes: 8 };
}

function criteriaFor(kind: CoreKind): TypedQualityCriteria {
  if (kind === "class") return { requireTypedMembers: true,
    relations: [{ source: "Alpha", target: "Beta", kinds: ["realization"], directed: true }] };
  if (kind === "er") return { requirePrimaryKeys: true, requiredForeignKeyConcepts: ["Beta"],
    relations: [{ source: "Alpha", target: "Beta", kinds: ["relationship"], directed: false,
      sourceCardinality: ["1"], targetCardinality: ["0..*", "1..*"] }] };
  if (kind === "sequence") return { relations: [{ source: "Alpha", target: "Beta", kinds: ["call"], directed: true }] };
  if (kind === "network") return { maxConnectedComponents: 1, requiredGroups: ["Secure Zone"] };
  return {};
}

function evaluate(kind: CoreKind, change?: (document: DiagramDocument) => void) {
  const document = documentFor(kind);
  change?.(document);
  const layout = compiled.get(kind)!;
  // Isolate semantic gates from routing: mutation must fail even with perfect geometry.
  return evaluateTypedQuality(fixtureFor(kind), document, { ...layout.graph, primaryBackbone: [] }, layout.report, criteriaFor(kind));
}

beforeAll(async () => {
  for (const kind of kinds) compiled.set(kind, await compileDiagramLayout(documentFor(kind), { preferWorker: false }));
});

describe("versioned type-sensitive quality gates", () => {
  it.each(kinds)("checks %s structure without requiring a flowchart backbone", (kind) => {
    const report = evaluate(kind);
    expect(report.checks.filter((check) => !check.passed)).toEqual([]);
    expect(report.automatedGatePassed).toBe(true);
    expect(report.legacy.passed).toBe(false);
    expect(report.backbonePolicy).toBe("diagnostic-only");
    expect(report.acceptance).toBe("not-assessed");
    expect(report.manualReviewRequired).toContain("domain-correctness-and-prompt-coverage");
  });

  const mutations: [CoreKind, string, (document: DiagramDocument) => void, string][] = [
    ["class", "wrong relationship kind", (d) => { d.semantic.edges[0].kind = "dependency"; }, "relation-contract:Alpha->Beta"],
    ["class", "reversed implementation", (d) => {
      d.semantic.edges[0].sourceId = "Beta"; d.semantic.edges[0].targetId = "Alpha";
    }, "class-hierarchy-kind-mismatch"],
    ["class", "untyped member", (d) => { d.semantic.nodes[0].data = { methods: [{ name: "execute", parameters: [] }] }; }, "class-typed-members"],
    ["class", "duplicate classifier id", (d) => { d.semantic.nodes.push({ ...d.semantic.nodes[0] }); }, "document-schema-and-references"],
    ["er", "missing fields", (d) => { d.semantic.nodes[0].data = {}; }, "er-structured-fields"],
    ["er", "missing primary key", (d) => { d.semantic.nodes[0].data = { fields: [{ name: "id", type: "int" }] }; }, "er-primary-keys"],
    ["er", "fake string foreign key", (d) => {
      d.semantic.nodes[1].data = { fields: [{ name: "id", type: "int", primaryKey: true, foreignKey: "false" }] };
    }, "foreign-key:Beta"],
    ["er", "swapped cardinalities", (d) => {
      d.semantic.edges[0].data = { sourceCardinality: "0..*", targetCardinality: "1" };
    }, "relation-contract:Alpha->Beta"],
    ["er", "unstructured cardinality", (d) => {
      d.semantic.edges[0].data = {}; d.semantic.edges[0].label = "1 — 0..*";
    }, "er-structured-cardinality"],
    ["sequence", "duplicate order", (d) => { d.semantic.edges[1].data = { order: 1 }; }, "sequence-invalid-order"],
    ["sequence", "return before call", (d) => { d.semantic.edges[1].data = { order: 0 }; }, "sequence-unmatched-return"],
    ["sequence", "undirected message", (d) => { d.semantic.edges[0].directed = false; }, "sequence-directed-messages"],
    ["sequence", "async instead of required sync", (d) => { d.semantic.edges[0].kind = "async"; }, "relation-contract:Alpha->Beta"],
    ["mindmap", "cycle", (d) => { d.semantic.edges.push(edge("ba", "Beta", "Alpha", "hierarchy")); }, "mindmap-cycle"],
    ["mindmap", "nonhierarchical relation", (d) => { d.semantic.edges[0].kind = "flow"; }, "mindmap-directed-hierarchy"],
    ["network", "unpopulated trust zone", (d) => { d.semantic.nodes.forEach((node) => { delete node.parentId; }); }, "populated-group:Secure Zone"],
    ["network", "missing parent reference", (d) => { d.semantic.nodes[0].parentId = "missing"; }, "document-schema-and-references"],
    ["network", "disconnected subgraphs", (d) => {
      d.semantic.nodes.push({ id: "Gamma", kind: "switch", label: "Gamma" }, { id: "Delta", kind: "switch", label: "Delta" });
      d.semantic.edges.push(edge("cd", "Gamma", "Delta", "network-link"));
    }, "connected-components"],
  ];
  it.each(mutations)("rejects %s: %s", (kind, _name, mutate, code) => {
    const report = evaluate(kind, mutate);
    expect(report.checks).toContainEqual(expect.objectContaining({ code, passed: false }));
    expect(report.automatedGatePassed).toBe(false);
  });

  it("accepts a reversed ER serialization only when both endpoint cardinalities reverse with it", () => {
    const report = evaluate("er", (document) => {
      document.semantic.edges[0] = { ...document.semantic.edges[0], sourceId: "Beta", targetId: "Alpha",
        data: { sourceCardinality: "0..*", targetCardinality: "1" } };
    });
    expect(report.automatedGatePassed).toBe(true);
  });

  it("keeps flowchart and architecture backbone gates until their replacement is designed", () => {
    const document = documentFor("class");
    const layout = compiled.get("class")!;
    for (const kind of ["flowchart", "architecture"] as const) {
      document.kind = kind;
      document.intent.kind = kind;
      const report = evaluateTypedQuality({ ...fixtureFor("class"), kind }, document,
        { ...layout.graph, primaryBackbone: [] }, layout.report);
      expect(report.checks).toContainEqual({ code: "legacy-backbone-coverage", passed: false, elementIds: [] });
    }
  });

  it("retains missing concepts without auto-approving plausible synonyms", () => {
    const report = evaluate("class", (document) => { document.semantic.nodes[0].label = "First classifier"; });
    expect(report.unresolvedConcepts).toEqual(["Alpha"]);
    expect(report.conceptEvidence[0].status).toBe("unresolved-needs-review");
    expect(report.automatedGatePassed).toBe(false);
  });

  it("does not replace a typed direct relationship with a multi-hop path", () => {
    const document = documentFor("class");
    document.semantic.nodes.push({ ...document.semantic.nodes[0], id: "Gamma", label: "Gamma" });
    document.semantic.edges = [edge("ag", "Alpha", "Gamma", "dependency"), edge("gb", "Gamma", "Beta", "realization")];
    const layout = compiled.get("class")!;
    const report = evaluateTypedQuality({ ...fixtureFor("class"), relationMaxHops: 4 }, document,
      layout.graph, layout.report, criteriaFor("class"));
    expect(report.legacy.relationRecall).toBe(1);
    expect(report.checks).toContainEqual(expect.objectContaining({ code: "relation-contract:Alpha->Beta", passed: false }));
  });

  it("requires an explicit self-call only when the fixture asks for one", () => {
    const document = documentFor("sequence");
    const layout = compiled.get("sequence")!;
    const criteria = { ...criteriaFor("sequence"), requiredSelfCalls: ["Beta"] };
    const before = evaluateTypedQuality(fixtureFor("sequence"), document, layout.graph, layout.report, criteria);
    expect(before.checks).toContainEqual({ code: "self-call:Beta", passed: false, elementIds: [] });
    document.semantic.edges.push({ ...edge("self", "Beta", "Beta", "call"), data: { order: 1.5 } });
    const after = evaluateTypedQuality(fixtureFor("sequence"), document, layout.graph, layout.report, criteria);
    expect(after.checks).toContainEqual({ code: "self-call:Beta", passed: true, elementIds: [] });
  });

  it("does not accept empty output or label collisions", () => {
    const layout = compiled.get("class")!;
    const document = documentFor("class");
    const report = evaluateTypedQuality(fixtureFor("class"), document, layout.graph,
      { ...layout.report, metrics: { ...layout.report.metrics, labelCollisionCount: 1 } });
    expect(report.checks).toContainEqual({ code: "label-collisions", passed: false, elementIds: [] });
    const empty = evaluate("class", (d) => { d.semantic = { nodes: [], containers: [], edges: [] }; });
    expect(empty.checks).toContainEqual({ code: "nonempty-diagram", passed: false, elementIds: [] });
  });

  it("does not infer a requested operation from a participant or a model assumption", () => {
    const document = documentFor("sequence");
    const layout = compiled.get("sequence")!;
    const criteria = { requiredMessages: [{ concept: "commit", source: "Beta", labels: ["commit"] }] };
    document.semantic.nodes[1].description = "Commits the transaction";
    document.diagnostics.push({ code: "model-assumption", severity: "info", message: "The commit operation is implicit" });
    const before = evaluateTypedQuality(fixtureFor("sequence"), document, layout.graph, layout.report, criteria);
    expect(before.checks).toContainEqual({ code: "required-message:commit", passed: false, elementIds: [] });
    document.semantic.edges[1].label = "commit and return";
    const after = evaluateTypedQuality(fixtureFor("sequence"), document, layout.graph, layout.report, criteria);
    expect(after.checks).toContainEqual({ code: "required-message:commit", passed: true, elementIds: ["ba"] });
  });
});
