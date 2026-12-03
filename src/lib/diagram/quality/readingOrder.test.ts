import { describe, expect, it } from "vitest";
import type { QualityScene } from "./types";
import { evaluateDiagramQuality } from "./evaluate";

function scene(folded = true): QualityScene {
  return { direction: "TD", edges: [], readingLayouts: { region: { direction: "LR", folded } },
    containers: [{ id: "region", bounds: { x: 0, y: 0, width: 900, height: 600 } }],
    nodes: [[40, 40], [240, 30], [440, 40], [440, 240], [240, 240], [40, 240]].map(([x, y], order) =>
      ({ id: `n${order}`, order, containerId: "region", bounds: { x, y, width: 100, height: 80 } })) };
}

describe("region reading order", () => {
  it("accepts local horizontal flow and its alternating fold despite global TD and unequal text heights", () => {
    expect(evaluateDiagramQuality(scene()).metrics.readingOrderViolationCount).toBe(0);
    const straight = scene(false); straight.nodes = straight.nodes.slice(0, 3);
    expect(evaluateDiagramQuality(straight).metrics.readingOrderViolationCount).toBe(0);
  });
  it("still detects swapped content within a row and across fold rows", () => {
    const within = scene();
    [within.nodes[4].bounds, within.nodes[5].bounds] = [within.nodes[5].bounds, within.nodes[4].bounds];
    expect(evaluateDiagramQuality(within).metrics.readingOrderViolationCount).toBeGreaterThan(0);
    const across = scene();
    [across.nodes[1].bounds, across.nodes[4].bounds] = [across.nodes[4].bounds, across.nodes[1].bounds];
    expect(evaluateDiagramQuality(across).metrics.readingOrderViolationCount).toBeGreaterThan(0);
  });
  it("preserves legacy warnings and does not treat an unfolded horizontal graph as a snake", () => {
    const legacy = scene(); delete legacy.readingLayouts;
    expect(evaluateDiagramQuality(legacy).metrics.readingOrderViolationCount).toBeGreaterThan(0);
    expect(evaluateDiagramQuality(scene(false)).metrics.readingOrderViolationCount).toBeGreaterThan(0);
    const reverse = scene(); reverse.readingLayouts!.region.direction = "RL";
    for (const node of reverse.nodes) node.bounds.x = 580 - node.bounds.x;
    expect(evaluateDiagramQuality(reverse).metrics.readingOrderViolationCount).toBe(0);
  });
});
