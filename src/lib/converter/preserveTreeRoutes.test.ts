import { describe, expect, it } from "vitest";
import { preserveTreeRoutes } from "./preserveTreeRoutes";

const root = { id: "root", type: "rectangle", x: 200, y: 0, width: 160, height: 64 };
const child = { id: "child", type: "rectangle", x: 0, y: 144, width: 160, height: 64 };
const route = { id: "edge", type: "arrow", x: 280, y: 64, width: 200, height: 80,
  points: [[0, 0], [0, 40], [-200, 40], [-200, 80]], start: { id: "root" }, end: { id: "child" },
  customData: { autoflow: { role: "edge", routeMode: "compiled-tree" } } };
const converted = { ...route, x: 200, y: 32, points: [[0, 0], [-40, 0], [-40, 112]],
  startBinding: { elementId: "root" }, endBinding: { elementId: "child" } };

describe("compiled tree native route preservation", () => {
  it("also preserves newly compiled architecture paths without rewriting saved edits", () => {
    const source = { ...route, customData: { autoflow: { role: "edge", routeMode: "compiled-orthogonal" } } };
    expect(preserveTreeRoutes([root, child, converted], [root, child, source])[2])
      .toMatchObject({ x: route.x, y: route.y, points: route.points, elbowed: true });
    expect(preserveTreeRoutes([root, child, converted], [root, child, { ...source, versionNonce: 12 }])[2]).toBe(converted);
  });
  it("restores exact compiler coordinates and fixed parent-bottom / child-top anchors", () => {
    const output = preserveTreeRoutes([root, child, converted], [root, child, route]);
    expect(output[2]).toMatchObject({ x: 280, y: 64, points: route.points, elbowed: true,
      startBinding: { elementId: "root", fixedPoint: [0.5, 1] },
      endBinding: { elementId: "child", fixedPoint: [0.5, 0] } });
    expect(output[2].points).not.toBe(route.points);
    expect(converted.x).toBe(200);
  });

  it.each(["unmarked", "saved", "diagonal", "dangling"])("does not rewrite %s geometry", kind => {
    const source = structuredClone(route) as typeof route & { versionNonce?: number };
    if (kind === "unmarked") source.customData.autoflow.routeMode = "";
    if (kind === "saved") source.versionNonce = 12;
    if (kind === "diagonal") source.points = [[0, 0], [-200, 80]];
    if (kind === "dangling") source.end.id = "missing";
    expect(preserveTreeRoutes([root, child, converted], [root, child, source])[2]).toBe(converted);
  });
});
