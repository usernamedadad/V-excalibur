import { describe, expect, it } from "vitest";
import ragSample from "./captured/rag-complete-2026-09-23.json";
import { createDiagramDocument } from "../ir/factory";
import { parseDiagramDocument } from "../ir/schema";
import { compileDiagramLayout } from "../layout/compileLayout";
import { evaluateSemanticCompleteness } from "./evaluateSemanticCompleteness";
import { qualityRegressionCases } from "./qualityRegressionCases";
import { roleRelationCriteria } from "./evaluateRoleRelations";
import { adjudicateSemanticReview, buildSemanticReview } from "./buildSemanticReview";

describe("semantic human-review evidence", () => {
  it("shows the RAG neighbor without altering the frozen failure", async () => {
    const document = parseDiagramDocument(ragSample);
    const fixture = qualityRegressionCases.find((item) => item.id === "rag-complete")!.fixture;
    const report = (await compileDiagramLayout(document, { preferWorker: false })).report;
    const frozen = evaluateSemanticCompleteness(fixture, document, report, roleRelationCriteria[fixture.id]);
    const before = JSON.stringify({ document, fixture, frozen });
    const review = buildSemanticReview(document, frozen);
    expect(review.frozenAutomatedGatePassed).toBe(false);
    expect(review.acceptance).toBe("evidence-only-not-an-acceptance-gate");
    expect(review.concepts.find((item) => item.concept === "分块")).toMatchObject({
      status: "needs-human-review", frozenMatchedElementIds: [],
      adjacentCandidates: [expect.objectContaining({ id: "splitter", label: "文本分割" })],
    });
    expect(review.relations.find((item) => item.source === "解析" && item.target === "分块"))
      .toMatchObject({ frozenStatus: "unresolved-endpoints",
        incidentEdges: expect.arrayContaining([expect.objectContaining({ targetId: "splitter" })]) });
    const adjudicated = adjudicateSemanticReview(review, [{ concept: "分块", verdict: "equivalent-visible",
      elementIds: ["splitter"], reason: "文本分割位于文档解析之后，并承担切分文本的可见职责" }]);
    expect(adjudicated.awaitingReview).toEqual([]);
    expect(adjudicated.frozenAutomatedGatePassed).toBe(false);
    expect(() => adjudicateSemanticReview(review, [{ concept: "分块", verdict: "equivalent-visible",
      elementIds: ["missing-id"], reason: "unsupported" }])).toThrow("Unknown review element");
    expect(JSON.stringify({ document, fixture, frozen })).toBe(before);
  });

  it("does not invent equivalents when the actual concept is absent in another domain", async () => {
    const document = createDiagramDocument({ kind: "architecture" });
    document.semantic.nodes = [
      { id: "sensor", label: "Sensor", kind: "device" },
      { id: "decoder", label: "Decoder", kind: "service" },
    ];
    document.semantic.edges = [{ id: "signal", sourceId: "sensor", targetId: "decoder", kind: "data", directed: true }];
    const fixture = { id: "signals", kind: "architecture" as const, locale: "en" as const, prompt: "signals",
      requiredConcepts: ["Sensor", "Calibration"], requiredRelations: [["Sensor", "Calibration"]] as [string, string][],
      conceptMatchMode: "labels" as const };
    const report = (await compileDiagramLayout(document, { preferWorker: false })).report;
    const frozen = evaluateSemanticCompleteness(fixture, document, report);
    const review = buildSemanticReview(document, frozen);
    expect(review.concepts.find((item) => item.concept === "Calibration")).toMatchObject({
      status: "needs-human-review", adjacentCandidates: [expect.objectContaining({ label: "Decoder" })],
    });
    expect(review.frozenAutomatedGatePassed).toBe(false);
    expect(review.relations[0].frozenStatus).toBe("unresolved-endpoints");
    const adjudicated = adjudicateSemanticReview(review, [{ concept: "Calibration", verdict: "genuinely-missing",
      elementIds: [], reason: "No calibration operation is visible; decoder performs a different function." }]);
    expect(adjudicated.humanFindings[0].verdict).toBe("genuinely-missing");
    expect(adjudicated.frozenAutomatedGatePassed).toBe(false);
  });
});
