import { expect, it, vi } from "vitest";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { expandLibraryElements } from "./instantiate";
import { measuredLibraryBounds } from "./measuredBounds";

it("fits a path whose artwork extends above and left of its stored origin", () => {
  const source = [{ id: "path", type: "line", x: 100, y: 100, width: 40, height: 60, angle: 0,
    points: [[0, 0], [-40, -60]], groupIds: [], boundElements: null }] as unknown as ExcalidrawElement[];
  const measure = vi.fn(() => [60, 40, 100, 100] as const);
  const bounds = measuredLibraryBounds(source, measure);
  const parts = expandLibraryElements({ id: "placed", x: 300, y: 200, width: 80, height: 120 }, source, bounds);
  expect(measure).toHaveBeenCalledWith(source);
  expect(parts[0]).toMatchObject({ x: 300, y: 200, width: 80, height: 120 });
  expect(parts[1]).toMatchObject({ x: 380, y: 320, points: [[0, 0], [-80, -120]] });
  expect(source[0]).toMatchObject({ x: 100, y: 100, points: [[0, 0], [-40, -60]] });
});

it("preserves the source rotation while fitting its measured union", () => {
  const source = [{ id: "rotated", type: "rectangle", x: 0, y: 0, width: 100, height: 20, angle: Math.PI / 2,
    groupIds: [], boundElements: null }] as unknown as ExcalidrawElement[];
  const bounds = measuredLibraryBounds(source, () => [40, -40, 60, 60]);
  const parts = expandLibraryElements({ id: "placed", x: 200, y: 300, width: 40, height: 200 }, source, bounds);
  expect(parts[1]).toMatchObject({ x: 120, y: 380, width: 200, height: 40, angle: Math.PI / 2 });
});

it.each([[0, 0, 0, 20], [0, 0, 20, -1], [NaN, 0, 20, 20], [0, 0, Infinity, 20], [0, 0, 60_001, 20]])(
  "rejects invalid or excessive SDK bounds %j", (...bounds) => {
    const source = [{ id: "shape" }] as ExcalidrawElement[];
    expect(() => measuredLibraryBounds(source, () => bounds as [number, number, number, number])).toThrow("实际边界无效");
  });
