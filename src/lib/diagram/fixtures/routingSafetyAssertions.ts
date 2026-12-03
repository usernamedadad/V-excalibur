import { expect } from "vitest";
import type { LayoutGraph } from "../layout/types";
import type { QualityMetrics } from "../quality/types";

/** Frozen counts predate outward endpoint protection. Limit added bends to one
 * per protected endpoint; separately reviewed candidate changes are explicit. */
export function expectSafetyAdjustedMetrics(graph: LayoutGraph, metrics: QualityMetrics,
  historical: QualityMetrics, id: string,
  candidateChanges: Partial<Pick<QualityMetrics, "spacingDeviationCount" | "readingOrderViolationCount" | "spaceUtilization">> = {},
): void {
  expect({ ...metrics, bendCount: historical.bendCount }, id).toEqual({ ...historical, ...candidateChanges });
  expect(metrics.bendCount, `${id}: bounded endpoint detours`).toBeLessThanOrEqual(historical.bendCount + graph.edges.length * 2);
  expectOutwardEndpoints(graph);
}

/** Inspect the actual route boundary tangents independently of port selection. */
export function expectOutwardEndpoints(graph: LayoutGraph): void {
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  for (const edge of graph.edges) {
    const endpoints = [[edge.sourceId, edge.points[0], edge.points[1]],
      [edge.targetId, edge.points.at(-1), edge.points.at(-2)]] as const;
    for (const [id, port, next] of endpoints) {
      const box = nodes.get(id);
      if (!box) continue;
      expect(Boolean(port && next), `${edge.id}:${id}: route exists`).toBe(true);
      if (!port || !next) continue;
      const near = (a: number, b: number) => Math.abs(a - b) < .001;
      const normal = near(port.x, box.x) && near(next.y, port.y) && next.x < port.x
        || near(port.x, box.x + box.width) && near(next.y, port.y) && next.x > port.x
        || near(port.y, box.y) && near(next.x, port.x) && next.y < port.y
        || near(port.y, box.y + box.height) && near(next.x, port.x) && next.y > port.y;
      expect(normal, `${edge.id}:${id}: normal outward connection`).toBe(true);
    }
  }
}
