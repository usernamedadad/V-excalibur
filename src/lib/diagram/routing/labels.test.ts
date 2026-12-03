import { describe, expect, it } from "vitest";
import { placeEdgeLabel } from "./labels";

describe("placeEdgeLabel", () => {
  it("moves a label away from an obstacle when a clear offset exists", () => {
    const label = placeEdgeLabel(
      "request",
      [{ x: 0, y: 50 }, { x: 200, y: 50 }],
      [{ x: 70, y: 35, width: 60, height: 30 }],
    );

    expect(label).toBeDefined();
    expect(label?.y).not.toBe(50 - (label?.height ?? 0) / 2);
  });

  it("keeps a deterministic least-collision fallback instead of dropping text", () => {
    const obstacles = [{ x: -100, y: -100, width: 400, height: 300 }];
    const first = placeEdgeLabel("always visible", [{ x: 0, y: 50 }, { x: 200, y: 50 }], obstacles);
    const second = placeEdgeLabel("always visible", [{ x: 0, y: 50 }, { x: 200, y: 50 }], obstacles);

    expect(first).toBeDefined();
    expect(first).toEqual(second);
  });

  it("tries one-third positions when the segment midpoint is blocked", () => {
    const label = placeEdgeLabel(
      "request",
      [{ x: 0, y: 50 }, { x: 300, y: 50 }],
      [{ x: 130, y: -100, width: 40, height: 300 }],
    );

    expect(label).toBeDefined();
    expect((label?.x ?? 0) + (label?.width ?? 0) / 2).toBeCloseTo(100);
  });

  it("tries wider perpendicular offsets before falling back to a collision", () => {
    const label = placeEdgeLabel(
      "request",
      [{ x: 0, y: 50 }, { x: 300, y: 50 }],
      [{ x: -100, y: 24, width: 500, height: 52 }],
    );

    expect(label).toBeDefined();
    expect(label?.y).toBeGreaterThan(76);
  });

  it.each([false, true])("uses actual free intervals in a crowded segment (horizontal: %s)", (horizontal) => {
    const transform = (rect: { x: number; y: number; width: number; height: number }) => horizontal
      ? { x: rect.y, y: rect.x, width: rect.height, height: rect.width } : rect;
    const obstacles = [
      { x: -200, y: -100, width: 400, height: 100 },
      { x: -200, y: 80, width: 400, height: 100 },
      { x: -200, y: 31.225, width: 400, height: 17.55 },
    ].map(transform);
    const points = horizontal ? [{ x: 0, y: 0 }, { x: 80, y: 0 }]
      : [{ x: 0, y: 0 }, { x: 0, y: 80 }];
    // A short label also fits the horizontal corridor; midpoint/thirds do not.
    const label = placeEdgeLabel("xxx", points, obstacles)!;
    expect(obstacles.some(obstacle => label.x < obstacle.x + obstacle.width
      && label.x + label.width > obstacle.x && label.y < obstacle.y + obstacle.height
      && label.y + label.height > obstacle.y)).toBe(false);
    expect(placeEdgeLabel("xxx", points, obstacles)).toEqual(label);
  });
});
