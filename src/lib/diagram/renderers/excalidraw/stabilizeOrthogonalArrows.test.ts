import { describe, expect, it } from "vitest";
import { stabilizeOrthogonalArrows } from "./stabilizeOrthogonalArrows";

const source = { id: "source", type: "rectangle", x: 0, y: 20, width: 100, height: 40 };
const target = { id: "target", type: "rectangle", x: 200, y: 20, width: 100, height: 48 };
const boundArrow = {
  id: "edge", type: "arrow", x: 100, y: 40, points: [[0, 0], [100, 0], [100, 4]],
  startBinding: { elementId: "source", focus: 0, gap: 1 },
  endBinding: { elementId: "target", focus: -1, gap: 1 },
  customData: { autoflow: { semanticId: "flow", role: "edge" } },
};

describe("stabilizeOrthogonalArrows", () => {
  it("preserves intermediate corridors as native editable fixed segments, leaving ends free", () => {
    const arrow = { ...boundArrow, points: [[0, 0], [25, 0], [25, -70], [75, -70], [75, 4], [100, 4]] };
    const result = stabilizeOrthogonalArrows([source, target, arrow]);
    expect(result[2].fixedSegments).toEqual([
      { index: 2, start: [25, 0], end: [25, -70] },
      { index: 3, start: [25, -70], end: [75, -70] },
      { index: 4, start: [75, -70], end: [75, 4] },
    ]);
    expect(result[2].points).toEqual(arrow.points);
    const restored = { ...arrow, elbowed: true,
      customData: { autoflow: { semanticId: "flow", role: "edge", routeMode: "compiled-orthogonal" } } };
    expect(stabilizeOrthogonalArrows([source, target, restored])[2].fixedSegments).toEqual(result[2].fixedSegments);
    expect(stabilizeOrthogonalArrows(result)).toBe(result);
    const manuallyRouted = { ...arrow, elbowed: true, fixedSegments: [{ index: 2, start: [25, 0], end: [25, -70] }] };
    const manual = [source, target, manuallyRouted];
    expect(stabilizeOrthogonalArrows(manual)).toBe(manual);
  });
  it("also pins two-point orthogonal routes without changing geometry or endpoints", () => {
    const straight = { ...boundArrow, points: [[0, 0], [100, 0]] };
    const output = stabilizeOrthogonalArrows([source, target, straight]);
    expect(output[2]).toMatchObject({ elbowed: true, points: straight.points,
      startBinding: { elementId: "source", fixedPoint: [1, 0.5] },
      endBinding: { elementId: "target", fixedPoint: [0, 20 / 48] } });
    expect(stabilizeOrthogonalArrows(output)).toBe(output);
  });
  it("uses fixed native anchors for a generated multi-segment bound arrow", () => {
    const input = [source, target, boundArrow];
    const output = stabilizeOrthogonalArrows(input);
    expect(output).not.toBe(input);
    expect(output[2]).toMatchObject({
      elbowed: true, roundness: null,
      startBinding: { elementId: "source", fixedPoint: [1, 0.5] },
      endBinding: { elementId: "target", fixedPoint: [0, 0.5] },
    });
    expect(boundArrow).not.toHaveProperty("elbowed");
    expect(stabilizeOrthogonalArrows(output)).toBe(output);
  });

  it("leaves freehand and diagonal routes alone", () => {
    const freehand = { ...boundArrow, customData: undefined };
    const diagonal = { ...boundArrow, points: [[0, 0], [40, 20], [100, 4]] };
    const input = [source, target, freehand, diagonal];
    expect(stabilizeOrthogonalArrows(input)).toBe(input);
  });

  it("does not turn a dangling or single-ended connection into an elbow", () => {
    const input = [source,
      { ...boundArrow, endBinding: { elementId: "missing" } },
      { ...boundArrow, endBinding: { elementId: "source" } },
    ];
    expect(stabilizeOrthogonalArrows(input)).toBe(input);
  });
});
