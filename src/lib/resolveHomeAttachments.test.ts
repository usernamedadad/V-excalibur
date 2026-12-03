import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { resolveHomeAttachments } from "./resolveHomeAttachments";

beforeEach(() => vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({baseUrl:"https://example.com/v1",modelId:"test",apiKey:"test-only"}) }));
afterEach(() => vi.unstubAllGlobals());
it("resolves authenticated links and documents with stable source identities", async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, data: { type: "link", name: "example.com", url: "https://example.com", content: "reference" } }) });
  vi.stubGlobal("fetch", fetch);
  const result = await resolveHomeAttachments([{ id: "a", name: "example.com", url: "https://example.com" }]);
  expect(result.contextSources[0]).toEqual({ id: "a", type: "link", name: "example.com", url: "https://example.com", content: "reference" });
  expect(result.referenceImages).toEqual([]);
  expect(fetch.mock.calls[0][0]).toBe("/api/context");
});
it("does not silently discard unreadable attachments", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({ success: false, message: "not readable" }) }));
  await expect(resolveHomeAttachments([{ id: "a", name: "link", url: "https://example.com" }])).rejects.toThrow("not readable");
});
it("does not fall back to vectorization when the image is not a diagram", async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, data: { format: "visual" } }) });
  vi.stubGlobal("fetch", fetch);
  await expect(resolveHomeAttachments([{ id: "i", name: "image", file: new File(["image"], "image.png", { type: "image/png" }) }])).rejects.toThrow("附件已保留");
  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[0][0]).toBe("/api/recognize-image");
});
