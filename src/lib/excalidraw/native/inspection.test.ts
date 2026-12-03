import { expect, it } from "vitest";
import { inspectNativeReadability, readabilityNotice } from "./inspection";
import type { SceneElement } from "./design";

const text = (id: string, x = 0, y = 0): SceneElement => ({ id, type: "text", x, y, width: 100, height: 30, text: "示例" });
const line = (id: string, points: number[][]): SceneElement => ({ id, type: "arrow", x: 0, y: 0, points });

it("finds overlapping measured texts but ignores edge touches and backgrounds", () => {
  const scene = [text("a"), text("b", 40), text("touch", 140),
    { id: "bg", type: "rectangle", x: 0, y: 0, width: 500, height: 500 }];
  const original = structuredClone(scene);
  expect(inspectNativeReadability(scene)).toEqual([{ kind: "text-overlap", elementIds: ["a", "b"] }]);
  expect(scene).toEqual(original);
});

it("detects horizontal, vertical and diagonal crossings without matching mere proximity", () => {
  const scene = [text("label", 50, 50), line("horizontal", [[0, 65], [200, 65]]),
    line("vertical", [[100, 0], [100, 100]]), line("diagonal", [[0, 0], [200, 130]]),
    line("near", [[0, 50], [200, 50]]), line("short", [[0, 65], [20, 65]]), line("zero", [[100, 65], [100, 65]])];
  expect(inspectNativeReadability(scene).map(issue => issue.elementIds)).toEqual([
    ["horizontal", "label"], ["vertical", "label"], ["diagonal", "label"],
  ]);
});

it("bounds diagnostic storage and describes capped counts as lower bounds", () => {
  const issues = inspectNativeReadability(Array.from({ length: 100 }, (_, index) => text(String(index))));
  expect(issues).toHaveLength(50);
  expect(readabilityNotice(issues)).toContain("至少 50 处文字重叠");
});

it("excludes a connector's own bound label and conservatively skips curved paths", () => {
  const path = line("edge", [[0, 15], [200, 15]]);
  expect(inspectNativeReadability([{ ...text("label"), containerId: "edge" }, path])).toEqual([]);
  for (const field of [{ angle: 1 }, { elbowed: true }, { roundness: { type: 2 } }]) {
    expect(inspectNativeReadability([text("label"), { ...path, ...field }])).toEqual([]);
  }
});

it("does not report invisible, deleted, rotated or unmeasured text", () => {
  for (const field of [{ isDeleted: true }, { opacity: 0 }, { angle: 1 }, { width: NaN }, { text: "" }]) {
    expect(inspectNativeReadability([text("a"), { ...text("b"), ...field }])).toEqual([]);
  }
});

it("reports only issues involving the AI edit or a changed text container", () => {
  const scene = [text("a"), { ...text("b", 40), containerId: "card" }, text("other", 300)];
  expect(inspectNativeReadability(scene, new Set(["other"]))).toEqual([]);
  expect(inspectNativeReadability(scene, new Set(["card"]))).toHaveLength(1);
  expect(inspectNativeReadability(scene, new Set())).toEqual([]);
});

it("reports geometric candidates rather than declaring acceptance or blocking saving", () => {
  expect(readabilityNotice([])).toBe("");
  expect(readabilityNotice(inspectNativeReadability([text("a"), text("b", 40)])))
    .toContain("可能遮挡：1 处文字重叠");
  expect(readabilityNotice(inspectNativeReadability([text("a"), text("b", 40)]), [text("a"), text("b", 40)]))
    .toContain("涉及“示例”");
});
