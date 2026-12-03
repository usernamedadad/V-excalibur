import { expect, it } from "vitest";
import { exportSceneElements } from "./excalidrawSelection";
import { safeExportName } from "./download";

it("includes bound labels but not unrelated arrows or deleted elements", () => {
  const elements = [{ id: "box", boundElements: [{ id: "label", type: "text" }, { id: "arrow", type: "arrow" }] }, { id: "label" }, { id: "arrow" }, { id: "removed", isDeleted: true }];
  expect(exportSceneElements(elements, { box: true }).map(element => element.id)).toEqual(["box", "label"]);
  expect(exportSceneElements(elements)).toHaveLength(3);
  expect(() => exportSceneElements(elements, { removed: true })).toThrow();
});
it("sanitizes native file names", () => { expect(safeExportName('a/b:c')).toBe('a-b-c'); });
