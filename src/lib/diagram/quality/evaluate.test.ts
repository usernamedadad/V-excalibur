import { describe, expect, it } from "vitest";
import { evaluateDiagramQuality } from "./evaluate";
import type { QualityScene } from "./types";

describe("evaluateDiagramQuality", () => {
  it("accepts a clean scene", () => {
    const scene: QualityScene = {
      nodes: [
        { id: "a", bounds: { x: 0, y: 0, width: 100, height: 60 } },
        { id: "b", bounds: { x: 200, y: 0, width: 100, height: 60 } },
      ],
      edges: [{ id: "e", sourceId: "a", targetId: "b", points: [{ x: 100, y: 30 }, { x: 200, y: 30 }] }],
    };

    const report = evaluateDiagramQuality(scene);

    expect(report.passed).toBe(true);
    expect(report.metrics.edgeThroughNodeCount).toBe(0);
    expect(report.metrics.nodeOverlapCount).toBe(0);
  });

  it("reports every hard geometry failure", () => {
    const scene: QualityScene = {
      containers: [{ id: "group", bounds: { x: 0, y: 0, width: 160, height: 100 } }],
      nodes: [
        {
          id: "a",
          bounds: { x: 10, y: 10, width: 100, height: 60 },
          textBounds: { x: 5, y: 20, width: 120, height: 20 },
          containerId: "group",
        },
        { id: "b", bounds: { x: 80, y: 20, width: 100, height: 60 }, containerId: "group" },
        { id: "blocker", bounds: { x: 220, y: 0, width: 80, height: 80 } },
        { id: "target", bounds: { x: 360, y: 0, width: 80, height: 80 } },
      ],
      edges: [
        { id: "through", sourceId: "a", targetId: "target", points: [{ x: 110, y: 40 }, { x: 360, y: 40 }] },
        { id: "broken", sourceId: "missing", targetId: "a", points: [] },
      ],
    };

    const report = evaluateDiagramQuality(scene);

    expect(report.passed).toBe(false);
    expect(report.metrics.nodeOverlapCount).toBeGreaterThan(0);
    expect(report.metrics.edgeThroughNodeCount).toBeGreaterThan(0);
    expect(report.metrics.invalidEndpointCount).toBe(1);
    expect(report.metrics.textOverflowCount).toBe(1);
    expect(report.metrics.containerOverflowCount).toBeGreaterThan(0);
  });

  it("counts crossing edges as a warning instead of a hard failure", () => {
    const report = evaluateDiagramQuality({
      nodes: [
        { id: "a", bounds: { x: 0, y: 0, width: 20, height: 20 } },
        { id: "b", bounds: { x: 100, y: 100, width: 20, height: 20 } },
        { id: "c", bounds: { x: 100, y: 0, width: 20, height: 20 } },
        { id: "d", bounds: { x: 0, y: 100, width: 20, height: 20 } },
      ],
      edges: [
        { id: "one", sourceId: "a", targetId: "b", points: [{ x: 20, y: 20 }, { x: 100, y: 100 }] },
        { id: "two", sourceId: "c", targetId: "d", points: [{ x: 100, y: 20 }, { x: 20, y: 100 }] },
      ],
    });

    expect(report.metrics.edgeCrossingCount).toBe(1);
    expect(report.passed).toBe(true);
  });

  it("tracks label, alignment, spacing, grouping and reading-order regressions", () => {
    const report = evaluateDiagramQuality({
      direction: "LR",
      containers: [
        { id: "left", bounds: { x: 0, y: 0, width: 180, height: 180 }, order: 0 },
        { id: "right", bounds: { x: 150, y: 0, width: 180, height: 180 }, order: 1 },
      ],
      nodes: [
        { id: "first", bounds: { x: 200, y: 10, width: 60, height: 40 }, rank: 0, order: 0 },
        { id: "second", bounds: { x: 100, y: 80, width: 60, height: 40 }, rank: 0, order: 1 },
        { id: "third", bounds: { x: 125, y: 220, width: 60, height: 40 }, rank: 0, order: 2 },
      ],
      edges: [{
        id: "labeled",
        sourceId: "first",
        targetId: "second",
        points: [{ x: 200, y: 30 }, { x: 160, y: 30 }, { x: 160, y: 100 }],
        labelBounds: { x: 205, y: 15, width: 30, height: 20 },
      }],
    });

    expect(report.metrics.labelCollisionCount).toBeGreaterThan(0);
    expect(report.metrics.alignmentDeviationCount).toBeGreaterThan(0);
    expect(report.metrics.spacingDeviationCount).toBeGreaterThan(0);
    expect(report.metrics.groupingViolationCount).toBeGreaterThan(0);
    expect(report.metrics.readingOrderViolationCount).toBeGreaterThan(0);
    expect(report.passed).toBe(true);
  });
});
