import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { compileDiagramLayout } from "../layout/compileLayout";
import type { GenerationFixture } from "./types";
import { evaluateGeneralityResult, summarizeGeneralityResults } from "./evaluateGenerality";

const fixture: GenerationFixture = {
  id: "neutral-review-process",
  kind: "flowchart",
  locale: "zh",
  prompt: "展示材料审核过程",
  requiredConcepts: ["提交材料", "复核", "归档"],
  requiredRelations: [["提交材料", "复核"], ["复核", "归档"]],
};

describe("evaluateGeneralityResult", () => {
  it("scores semantic recall, primary path and geometry with fixed criteria", async () => {
    const document = createDiagramDocument({ id: fixture.id, kind: fixture.kind, direction: "LR" });
    document.semantic.nodes = [
      { id: "submit", kind: "event", label: "提交材料", importance: "primary" },
      { id: "review", kind: "task", label: "人工复核", importance: "primary" },
      { id: "archive", kind: "event", label: "归档", importance: "primary" },
    ];
    document.semantic.edges = [
      { id: "one", kind: "flow", sourceId: "submit", targetId: "review", directed: true, importance: "primary" },
      { id: "two", kind: "flow", sourceId: "review", targetId: "archive", directed: true, importance: "primary" },
    ];
    const compiled = await compileDiagramLayout(document, { preferWorker: false });

    const result = evaluateGeneralityResult(fixture, document, compiled.graph, compiled.report);

    expect(result).toMatchObject({
      conceptRecall: 1,
      relationRecall: 1,
      isolatedNodeRate: 0,
      placeholderLabelRate: 0,
      primaryBackboneCoverage: 1,
      geometryHardErrors: 0,
      passed: true,
    });
  });

  it("reports missing concepts, relations and isolated nodes without domain rules", async () => {
    const document = createDiagramDocument({ id: fixture.id, kind: fixture.kind });
    document.semantic.nodes = [
      { id: "submit", kind: "event", label: "提交材料", importance: "primary" },
      { id: "orphan", kind: "note", label: "补充说明" },
    ];
    const compiled = await compileDiagramLayout(document, { preferWorker: false });

    const result = evaluateGeneralityResult(fixture, document, compiled.graph, compiled.report);

    expect(result.conceptRecall).toBeCloseTo(1 / 3);
    expect(result.relationRecall).toBe(0);
    expect(result.isolatedNodeRate).toBe(1);
    expect(result.missingConcepts).toEqual(["复核", "归档"]);
    expect(result.passed).toBe(false);
  });

  it("uses fixture aliases for cross-language concepts and relations", async () => {
    const aliasedFixture: GenerationFixture = {
      ...fixture,
      requiredConcepts: ["提交材料", "复核", "归档"],
      requiredRelations: [["提交材料", "复核"], ["复核", "归档"]],
      conceptAliases: {
        "提交材料": ["Document submission"],
        "复核": ["Human review"],
        "归档": ["Archive"],
      },
    };
    const document = createDiagramDocument({ id: fixture.id, kind: fixture.kind, direction: "LR" });
    document.semantic.nodes = [
      { id: "submit", kind: "event", label: "Document submission", importance: "primary" },
      { id: "review", kind: "task", label: "Human review", importance: "primary" },
      { id: "archive", kind: "event", label: "Archive", importance: "primary" },
    ];
    document.semantic.edges = [
      { id: "one", kind: "flow", sourceId: "submit", targetId: "review", directed: true, importance: "primary" },
      { id: "two", kind: "flow", sourceId: "review", targetId: "archive", directed: true, importance: "primary" },
    ];
    const compiled = await compileDiagramLayout(document, { preferWorker: false });

    const result = evaluateGeneralityResult(aliasedFixture, document, compiled.graph, compiled.report);

    expect(result.conceptRecall).toBe(1);
    expect(result.relationRecall).toBe(1);
    expect(result.missingConcepts).toEqual([]);
  });

  it("accepts a required relation connected through bounded intermediate steps", async () => {
    const document = createDiagramDocument({ id: fixture.id, kind: fixture.kind, direction: "LR" });
    document.semantic.nodes = [
      { id: "submit", kind: "event", label: "提交材料", importance: "primary" },
      { id: "queue", kind: "queue", label: "等待分派", importance: "secondary" },
      { id: "review", kind: "task", label: "复核", importance: "primary" },
      { id: "archive", kind: "event", label: "归档", importance: "primary" },
    ];
    document.semantic.edges = [
      { id: "one", kind: "flow", sourceId: "submit", targetId: "queue", directed: true, importance: "primary" },
      { id: "two", kind: "flow", sourceId: "queue", targetId: "review", directed: true, importance: "primary" },
      { id: "three", kind: "flow", sourceId: "review", targetId: "archive", directed: true, importance: "primary" },
    ];
    const compiled = await compileDiagramLayout(document, { preferWorker: false });

    const result = evaluateGeneralityResult(fixture, document, compiled.graph, compiled.report);

    expect(result.relationRecall).toBe(1);
    expect(result.missingRelations).toEqual([]);
  });

  it("summarizes a suite without hiding hard geometry errors", () => {
    const base = {
      fixtureId: "a", conceptRecall: 1, relationRecall: 1, isolatedNodeRate: 0,
      placeholderLabelRate: 0, primaryBackboneCoverage: 1, geometryHardErrors: 0,
      passed: true, missingConcepts: [], missingRelations: [],
    };

    const summary = summarizeGeneralityResults([
      base,
      { ...base, fixtureId: "b", conceptRecall: 0.5, geometryHardErrors: 2, passed: false },
    ]);

    expect(summary).toMatchObject({
      caseCount: 2,
      passRate: 0.5,
      averageConceptRecall: 0.75,
      totalGeometryHardErrors: 2,
    });
  });

  it("does not treat MoveCommand as Command or descriptions as classifier labels", async () => {
    const document = createDiagramDocument({ kind: "class" });
    document.semantic.nodes = [{ id: "move", kind: "class", label: "MoveCommand", description: "Implements Command" }];
    const compiled = await compileDiagramLayout(document, { preferWorker: false });
    const result = evaluateGeneralityResult({ ...fixture, conceptMatchMode: "labels",
      requiredConcepts: ["Command", "MoveCommand"], requiredRelations: [] }, document, compiled.graph, compiled.report);
    expect(result.missingConcepts).toEqual(["Command"]);
  });

  it("can require a direct relation without accepting a path through other nodes", async () => {
    const document = createDiagramDocument({ kind: "flowchart" });
    document.semantic.nodes = ["A", "B", "C"].map((id) => ({ id, kind: "process", label: id }));
    document.semantic.edges = [
      { id: "ab", kind: "flow", sourceId: "A", targetId: "B", directed: true },
      { id: "bc", kind: "flow", sourceId: "B", targetId: "C", directed: true },
    ];
    const compiled = await compileDiagramLayout(document, { preferWorker: false });
    const criteria = { ...fixture, conceptMatchMode: "labels" as const, requiredConcepts: ["A", "C"],
      requiredRelations: [["A", "C"]] as [string, string][] };
    expect(evaluateGeneralityResult({ ...criteria, relationMaxHops: 1 }, document, compiled.graph, compiled.report).missingRelations)
      .toEqual([["A", "C"]]);
    expect(evaluateGeneralityResult({ ...criteria, relationMaxHops: 2 }, document, compiled.graph, compiled.report).missingRelations)
      .toEqual([]);
  });
});
