import { afterEach, describe, expect, it, vi } from "vitest";
import { applySkeletonToExcalidraw } from "./applyElements";
import { convertToExcalidrawElements } from "@excalidraw/excalidraw";

vi.mock("@excalidraw/excalidraw", () => ({
  FONT_FAMILY: { Excalifont: 5 },
  convertToExcalidrawElements: vi.fn(elements => elements),
  restoreElements: vi.fn(elements => elements),
}));
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("native conversion font ordering", () => {
  it("retains explicit square corners and native unrounded routes", async () => {
    const elements = [{ id: "square", type: "rectangle", x: 0, y: 0, width: 160, height: 64, roundness: null },
      { id: "edge", type: "arrow", x: 0, y: 100, width: 160, height: 1, points: [[0, 0], [160, 0]], roundness: null }];
    const result = await applySkeletonToExcalidraw(elements);
    expect(result.elements.every(element => element.roundness === null)).toBe(true);
  });
  it("does not measure a skeleton while its font is still pending", async () => {
    let finish!: () => void;
    const loading = new Promise<void>(resolve => { finish = resolve; });
    const load = vi.fn(async () => { await loading; return []; });
    vi.stubGlobal("document", { fonts: { load } });
    const converted = applySkeletonToExcalidraw([{ type: "text", text: "stored readings", fontFamily: 5 }]);
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    expect(convertToExcalidrawElements).not.toHaveBeenCalled();
    finish(); await converted;
    expect(convertToExcalidrawElements).toHaveBeenCalledOnce();
  });

  it("does not remeasure full native elements or wait for unrelated fonts", async () => {
    const load = vi.fn(); vi.stubGlobal("document", { fonts: { load } });
    const native = { id: "edited", type: "text", text: "User edit", versionNonce: 123,
      x: 30, y: 40, width: 80, height: 20, fontFamily: 5 };
    const result = await applySkeletonToExcalidraw([native]);
    expect(load).not.toHaveBeenCalled();
    expect(convertToExcalidrawElements).not.toHaveBeenCalled();
    expect(result.elements[0]).toMatchObject(native);
  });
});
