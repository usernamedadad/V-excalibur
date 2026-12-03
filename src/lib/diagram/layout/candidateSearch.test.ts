import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import type { QualityMetrics, QualityReport } from "../quality/types";
import { buildLayoutGraph } from "./buildLayoutGraph";
import { buildLayoutCandidates, scoreLayoutQuality } from "./candidateSearch";

describe("layout candidate search", () => {
  it("builds deterministic candidates within a configurable budget", () => {
    const document = createDiagramDocument({ id: "candidate-budget", direction: "LR" });
    document.semantic.nodes = Array.from({ length: 8 }, (_, index) => ({
      id: `node-${index}`,
      kind: "service",
      label: `Node ${index}`,
    }));
    document.semantic.edges = [
      ["node-0", "node-7"], ["node-1", "node-6"], ["node-2", "node-5"], ["node-3", "node-4"],
    ].map(([sourceId, targetId], index) => ({
      id: `edge-${index}`, kind: "flow", sourceId, targetId, directed: true,
    }));
    const graph = buildLayoutGraph(document);
    const policy = { candidateLimit: 2, minimumNodeCount: 0, sweepRounds: 1 };
    const first = buildLayoutCandidates(graph, policy);
    const second = buildLayoutCandidates(graph, policy);

    expect(first).toEqual(second);
    expect(first.length).toBe(2);
    expect(first[0]).toBe(graph);
    expect(first[1].nodes.map((node) => node.order)).not.toEqual(graph.nodes.map((node) => node.order));
  });

  it("skips search below the complexity budget or when positions are locked", () => {
    const document = createDiagramDocument({ id: "candidate-skip", direction: "LR" });
    document.semantic.nodes = [{ id: "a", kind: "task", label: "A" }];
    const graph = buildLayoutGraph(document);

    expect(buildLayoutCandidates(graph, { minimumNodeCount: 2 })).toEqual([graph]);
    expect(buildLayoutCandidates(graph, { minimumNodeCount: 0, maximumNodeCount: 1 })).toEqual([graph]);
    graph.nodes[0].positionLocked = true;
    expect(buildLayoutCandidates(graph, { minimumNodeCount: 0 })).toEqual([graph]);
  });

  it("scores hard failures before crossing and bend improvements", () => {
    const clean = report({ edgeCrossingCount: 4, bendCount: 10 });
    const crossingImproved = report({ edgeCrossingCount: 3, bendCount: 12 });
    const hardFailure = report({ nodeOverlapCount: 1 });

    expect(scoreLayoutQuality(crossingImproved)).toBeLessThan(scoreLayoutQuality(clean));
    expect(scoreLayoutQuality(hardFailure)).toBeGreaterThan(scoreLayoutQuality(clean));
  });
});

function report(overrides: Partial<QualityMetrics>): QualityReport {
  return {
    passed: true,
    diagnostics: [],
    metrics: {
      nodeOverlapCount: 0,
      edgeThroughNodeCount: 0,
      invalidEndpointCount: 0,
      textOverflowCount: 0,
      containerOverflowCount: 0,
      edgeCrossingCount: 0,
      bendCount: 0,
      labelCollisionCount: 0,
      alignmentDeviationCount: 0,
      spacingDeviationCount: 0,
      groupingViolationCount: 0,
      readingOrderViolationCount: 0,
      spaceUtilization: 0.2,
      ...overrides,
    },
  };
}
