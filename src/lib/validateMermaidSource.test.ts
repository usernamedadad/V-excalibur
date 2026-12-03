import { beforeEach, expect, it, vi } from "vitest";
const renderer = vi.hoisted(() => ({ initialize: vi.fn(), parse: vi.fn() }));
vi.mock("mermaid", () => ({ default: renderer }));
import { validateMermaidSource } from "./validateMermaidSource";

beforeEach(() => { vi.clearAllMocks(); renderer.parse.mockReset(); });
it("rejects a known diagram prefix with invalid syntax before it can be committed", async () => {
  renderer.parse.mockRejectedValue(new Error("Parse error"));
  await expect(validateMermaidSource("flowchart LR\nA[unfinished", "studio", new AbortController().signal))
    .rejects.toThrow("原图未更改");
});
it("uses the current rendering configuration for valid generated source", async () => {
  renderer.parse.mockResolvedValue({ diagramType: "flowchart-v2" });
  await validateMermaidSource("flowchart LR\nA-->B", "sketch", new AbortController().signal);
  expect(renderer.initialize).toHaveBeenCalledWith(expect.objectContaining({ look: "handDrawn", securityLevel: "antiscript" }));
  expect(renderer.parse).toHaveBeenCalledWith("flowchart LR\nA-->B");
});
it("honors cancellation while waiting for the shared Mermaid queue", async () => {
  const cancel = new AbortController();
  const result = validateMermaidSource("flowchart LR\nA-->B", "studio", cancel.signal);
  cancel.abort();
  await expect(result).rejects.toThrow();
  expect(renderer.parse).not.toHaveBeenCalled();
});
