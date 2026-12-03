import { afterEach, expect, it, vi } from "vitest";
import { cropImage, cropPixels, normalizeCrop } from "./crop";

afterEach(() => vi.unstubAllGlobals());
it("clamps regions, supports reverse dragging, and retains at least one pixel", () => {
  expect(normalizeCrop({ x: -1, y: 0.5, width: 2, height: 1 })).toEqual({ x: 0, y: 0.5, width: 1, height: 0.5 });
  expect(cropPixels({ x: 0.25, y: 0.5, width: 0.5, height: 0.25 }, 200, 100)).toEqual({ x: 50, y: 50, width: 100, height: 25 });
  expect(cropPixels({ x: 1, y: 1, width: 0, height: 0 }, 1, 1)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  expect(() => normalizeCrop({ x: NaN, y: 0, width: 1, height: 1 })).toThrow();
  expect(() => cropPixels({ x: 0, y: 0, width: 1, height: 1 }, 0, 2)).toThrow();
});
function setup(width = 200, height = 100) {
  const bitmap = { width, height, close: vi.fn() };
  const drawImage = vi.fn();
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage }),
    toBlob: vi.fn((callback: (blob: Blob | null) => void) => callback(new Blob(["PNG"], { type: "image/png" }))) };
  vi.stubGlobal("createImageBitmap", vi.fn(async () => bitmap));
  vi.stubGlobal("document", { createElement: vi.fn(() => canvas) });
  return { bitmap, canvas, drawImage };
}
const file = () => new File(["image"], "source.jpeg", { type: "image/jpeg" });
it("draws only the selected pixels, emits a new PNG, and releases bitmap/canvas", async () => {
  const { bitmap, canvas, drawImage } = setup();
  const source = file();
  const result = await cropImage(source, { x: 0.25, y: 0.5, width: 0.5, height: 0.25 }, new AbortController().signal);
  expect(drawImage).toHaveBeenCalledWith(bitmap, 50, 50, 100, 25, 0, 0, 100, 25);
  expect(result.name).toBe("source-crop.png"); expect(result.type).toBe("image/png");
  expect(source.name).toBe("source.jpeg");
  expect(bitmap.close).toHaveBeenCalledOnce(); expect(canvas.width + canvas.height).toBe(0);
});
it("closes a bitmap decoded after cancellation without creating a canvas or returning a file", async () => {
  const { bitmap } = setup();
  let release!: (value: typeof bitmap) => void;
  vi.stubGlobal("createImageBitmap", vi.fn(() => new Promise(resolve => { release = resolve; })));
  const controller = new AbortController();
  const pending = cropImage(file(), { x: 0, y: 0, width: 1, height: 1 }, controller.signal);
  const rejected = expect(pending).rejects.toThrow();
  controller.abort(); release(bitmap); await rejected;
  expect(bitmap.close).toHaveBeenCalledOnce(); expect(document.createElement).not.toHaveBeenCalled();
});
it("leaves encoding promptly on abort, closes resources, and ignores a late blob", async () => {
  const { bitmap, canvas } = setup();
  let release!: (blob: Blob) => void;
  canvas.toBlob.mockImplementation(callback => { release = callback; });
  const controller = new AbortController();
  const pending = cropImage(file(), { x: 0, y: 0, width: 1, height: 1 }, controller.signal);
  const rejected = expect(pending).rejects.toThrow();
  await Promise.resolve(); controller.abort(); await rejected;
  release(new Blob(["late"]));
  expect(bitmap.close).toHaveBeenCalledOnce(); expect(canvas.width + canvas.height).toBe(0);
});
it("does not allocate an oversized crop or start an already-aborted decode", async () => {
  const { bitmap } = setup(4096, 4096);
  const controller = new AbortController();
  await expect(cropImage(file(), { x: 0, y: 0, width: 1, height: 1 }, controller.signal)).rejects.toThrow("2048");
  expect(document.createElement).not.toHaveBeenCalled(); expect(bitmap.close).toHaveBeenCalledOnce();
  controller.abort();
  await expect(cropImage(file(), { x: 0, y: 0, width: 0.5, height: 0.5 }, controller.signal)).rejects.toThrow();
  expect(createImageBitmap).toHaveBeenCalledOnce();
});
