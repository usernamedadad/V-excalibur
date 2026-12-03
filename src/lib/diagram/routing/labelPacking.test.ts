import { describe, expect, it } from "vitest";
import type { LayoutEdge } from "../layout/types";
import { packCollidingEdgeLabels } from "./labelPacking";

function edge(id: string, x: number, routeLocked = false): LayoutEdge {
  return { id, sourceId: "s", targetId: "t", kind: "request", label: "request", directed: true,
    points: [{ x, y: 0 }, { x, y: 100 }], routingPriority: 50, routeLocked,
    labelBounds: { x: x - 26, y: 40, width: 52, height: 18 } };
}

describe("final edge label packing", () => {
  it("repositions only a colliding generated label, preserving paths, IDs and input", () => {
    const input = [edge("a", 0), edge("b", 12), edge("c", 200)];
    const before = structuredClone(input);
    const result = packCollidingEdgeLabels(input, []);
    expect(input).toEqual(before);
    expect(result[0].labelBounds).not.toEqual(before[0].labelBounds);
    expect(result[1]).toBe(input[1]);
    expect(result[2]).toBe(input[2]);
    expect(result.map(item => ({ ...item, labelBounds: undefined })))
      .toEqual(before.map(item => ({ ...item, labelBounds: undefined })));
    expect(packCollidingEdgeLabels(result, [])).toEqual(result);
  });

  it("reserves locked labels regardless of their priority and never moves them", () => {
    const manual = { ...edge("z", 12, true), routingPriority: 0 };
    const input = [edge("a", 0), manual];
    const result = packCollidingEdgeLabels(input, []);
    expect(result[1]).toBe(manual);
    expect(result[0].labelBounds).not.toEqual(input[0].labelBounds);
  });

  it("retains unresolved evidence instead of relocating a collision", () => {
    const input = [edge("a", 0), edge("b", 12)];
    expect(packCollidingEdgeLabels(input, [{ x: -200, y: -200, width: 400, height: 500 }])).toEqual(input);
  });
});
