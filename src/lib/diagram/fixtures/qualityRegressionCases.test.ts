import { describe, expect, it } from "vitest";
import { compileDiagramLayout } from "../layout/compileLayout";
import { sceneFromDiagram } from "../../scene/fromDiagram";
import { assertSceneDocument } from "../../scene/validate";
import { evaluateGeneralityResult } from "./evaluateGenerality";
import { qualityRegressionBaselines, qualityRegressionCases } from "./qualityRegressionCases";
import { expectSafetyAdjustedMetrics } from "./routingSafetyAssertions";

// Outward endpoint costs select a different SaaS candidate. The causal probe
// reproduces every old metric when that protection alone is disabled. Keep
// the historical fixture unchanged and make this reviewed soft drift visible.
const endpointSafetyCandidateChanges = {
  "saas-complex": { spacingDeviationCount: 1, readingOrderViolationCount: 1, spaceUtilization: 0.13168633047671172 },
};

describe("foundation quality regression cases", () => {
  it("keeps RAG, complex SaaS and a cross-domain case as deterministic semantic baselines", () => {
    expect(qualityRegressionCases.map((item) => item.id)).toEqual([
      "rag-complete", "saas-complex", "medical-triage",
    ]);
    expect(new Set(qualityRegressionCases.map((item) => item.domain)).size).toBe(3);
  });

  it("compiles every baseline into valid Scene IR with stable IDs and full source mapping", async () => {
    for (const item of qualityRegressionCases) {
      const first = await compileDiagramLayout(item.document, { preferWorker: false });
      const second = await compileDiagramLayout(item.document, { preferWorker: false });
      const scene = sceneFromDiagram(item.document, first.graph);
      const repeated = sceneFromDiagram(item.document, second.graph);
      assertSceneDocument(scene);

      expect(scene.elements.map((element) => element.id), item.id)
        .toEqual(repeated.elements.map((element) => element.id));
      expect(scene.elements.every((element) => element.sourceRef.documentId === item.document.id), item.id).toBe(true);
      const semantic = evaluateGeneralityResult(item.fixture, item.document, first.graph, first.report);
      expect(semantic.missingConcepts, item.id).toEqual([]);
      expect(semantic.missingRelations, item.id).toEqual([]);
      expect(semantic.geometryHardErrors, item.id).toBe(0);
      const baseline = qualityRegressionBaselines[item.id];
      expectSafetyAdjustedMetrics(first.graph, first.report.metrics, baseline.metrics, item.id,
        endpointSafetyCandidateChanges[item.id as keyof typeof endpointSafetyCandidateChanges]);
      expect(first.report.metrics, `${item.id}: deterministic current metrics`).toEqual(second.report.metrics);
      // The frozen layout/semantic baseline is unchanged; every visible edge label
      // now owns exactly one additional native backing shape for route masking.
      const labels = first.graph.edges.filter(edge => edge.label && edge.labelBounds).length;
      expect(scene.elements.filter(element => element.id.endsWith("-label-backing")), item.id).toHaveLength(labels);
      expect(scene.elements.length, item.id).toBe(baseline.sceneElementCount + labels);
    }
  }, 15_000);
});
