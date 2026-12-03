import { describe, expect, it } from "vitest";
import { fitMermaidViewport, zoomMermaidViewport } from "./mermaidViewport";

describe("Mermaid native-unit viewport", () => {
  it("fits a wide diagram using SVG viewBox dimensions", () => {
    const view = fitMermaidViewport({ width: 1037, height: 90 }, { width: 1560, height: 1024 })!;
    expect(view.zoom).toBeCloseTo(1464 / 1037);
    expect(view.panX).toBeCloseTo(48);
    expect(view.panY + 45 * view.zoom).toBeCloseTo(512);
  });
  it("caps small-diagram enlargement without stretching its aspect ratio", () => {
    expect(fitMermaidViewport({ width: 250, height: 70 }, { width: 1560, height: 1024 }))
      .toEqual({ zoom: 2, panX: 530, panY: 442 });
  });
  it("fits tall content without clipping", () => {
    const view = fitMermaidViewport({ width: 140, height: 798 }, { width: 1560, height: 1024 })!;
    expect(view.zoom * 798).toBeCloseTo(928);
    expect(view.panY).toBeCloseTo(48);
  });
  it.each([
    [{ width: 0, height: 50 }, { width: 800, height: 600 }],
    [{ width: 100, height: Number.NaN }, { width: 800, height: 600 }],
    [{ width: 100, height: 50 }, { width: 0, height: 600 }],
    [{ width: 100, height: 50 }, { width: 800, height: 80 }],
  ])("does not fit empty or hidden content", (content, canvas) => {
    expect(fitMermaidViewport(content, canvas)).toBeNull();
  });
  it("keeps the pointer's content point fixed while zooming", () => {
    const original = { panX: 200, panY: 100, zoom: 1.5 }, anchor = { x: 450, y: 300 };
    const next = zoomMermaidViewport(original, 2, anchor);
    expect((anchor.x - next.panX) / next.zoom).toBeCloseTo((anchor.x - original.panX) / original.zoom);
    expect((anchor.y - next.panY) / next.zoom).toBeCloseTo((anchor.y - original.panY) / original.zoom);
    expect(original).toEqual({ panX: 200, panY: 100, zoom: 1.5 });
  });
  it.each([[-1, 0.1], [10, 3]])("preserves manual zoom limits", (requested, expected) => {
    expect(zoomMermaidViewport({ panX: 0, panY: 0, zoom: 1 }, requested, { x: 100, y: 100 }).zoom).toBe(expected);
  });
  it("leaves invalid transforms untouched", () => {
    const view = { panX: 1, panY: 2, zoom: 0 };
    expect(zoomMermaidViewport(view, 1, { x: 100, y: 100 })).toBe(view);
  });
});
