import { describe, expect, it } from "vitest";
import sample from "./captured/saas-complex.json";
import ragSample from "./captured/rag-complete-2026-09-23.json";
import { parseDiagramDocument } from "../ir/schema";
import { compileDiagramLayout } from "../layout/compileLayout";
import { scoreLayoutQuality } from "../layout/candidateSearch";
import { evaluateSemanticCompleteness } from "./evaluateSemanticCompleteness";
import { qualityRegressionCases } from "./qualityRegressionCases";
import { roleRelationCriteria } from "./evaluateRoleRelations";
import { expectOutwardEndpoints } from "./routingSafetyAssertions";

/** Captured DeepSeek output; no model calls. Keep failures reproducible across routing changes. */
describe("captured complex architecture routing", () => {
  it("keeps the new RAG geometry while preserving the frozen semantic failure", async () => {
    const document = parseDiagramDocument(ragSample);
    const fixture = qualityRegressionCases.find((item) => item.id === "rag-complete")!.fixture;
    const before = JSON.stringify(document);
    const compiled = await compileDiagramLayout(document, { preferWorker: false });
    expect(compiled.report.metrics).toMatchObject({
      edgeCrossingCount: 0, nodeOverlapCount: 0, edgeThroughNodeCount: 0,
      invalidEndpointCount: 0, labelCollisionCount: 0, groupingViolationCount: 0,
    });
    // The historical 14-bend route has eight tangential endpoints. Retain its
    // count as provenance, allowing at most one extra bend per protected end.
    expect(compiled.report.metrics.bendCount).toBeLessThanOrEqual(14 + document.semantic.edges.length * 2);
    expectOutwardEndpoints(compiled.graph);
    const semantic = evaluateSemanticCompleteness(fixture, document, compiled.report, roleRelationCriteria[fixture.id]);
    expect(semantic.automatedGatePassed).toBe(false);
    expect(semantic.concepts.find((item) => item.concept === "分块")?.matchedElementIds).toEqual([]);
    expect(JSON.stringify(document)).toBe(before);
  });

  it("reduces crossings without sacrificing hard geometry or changing semantics", async () => {
    const document = parseDiagramDocument(sample);
    const before = JSON.stringify(document);
    // Keep the historical baseline's penalty explicit when the production default evolves.
    const baseline = await compileDiagramLayout(document, {
      preferWorker: false, routing: { conflictGridSearch: false, crossingPenalty: 240,
        crossingRepairAlternates: false, crossingRepairPortVariants: false },
    });
    const legacyRefined = await compileDiagramLayout(document, {
      preferWorker: false, routing: { crossingRepairAlternates: false, crossingRepairPortVariants: false },
    });
    const refined = await compileDiagramLayout(document, { preferWorker: false });
    // Historical counts (19 -> 11 -> 9 crossings, 52 refined bends) predate
    // endpoint safety. Its causal comparison is archived with the handoff.
    expect(legacyRefined.report.metrics.edgeCrossingCount).toBeLessThanOrEqual(baseline.report.metrics.edgeCrossingCount);
    expect(refined.report.metrics.edgeCrossingCount).toBeLessThan(legacyRefined.report.metrics.edgeCrossingCount);
    expect(refined.report.metrics.edgeCrossingCount).toBeLessThanOrEqual(9);
    expect(refined.report.metrics.bendCount).toBeLessThanOrEqual(52 + document.semantic.edges.length * 2);
    expectOutwardEndpoints(baseline.graph);
    expectOutwardEndpoints(legacyRefined.graph);
    expectOutwardEndpoints(refined.graph);
    expect(refined.report.metrics).toMatchObject({
      nodeOverlapCount: 0, edgeThroughNodeCount: 0, invalidEndpointCount: 0,
      textOverflowCount: 0, containerOverflowCount: 0, labelCollisionCount: 0, groupingViolationCount: 0,
    });
    expect(scoreLayoutQuality(refined.report)).toBeLessThan(scoreLayoutQuality(baseline.report));
    expect(JSON.stringify(document)).toBe(before);
    expect(refined.graph.edges.map((edge) => [edge.id, edge.sourceId, edge.targetId]))
      .toEqual(document.semantic.edges.map((edge) => [edge.id, edge.sourceId, edge.targetId]));
  // Three compilations share the CI worker pool; this is a runner timeout, not a quality threshold.
  }, 20_000);
});
