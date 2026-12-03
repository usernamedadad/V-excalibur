import { describe, expect, it } from "vitest";
import { reasoningOptions } from "./reasoningOptions";
import { nativeGenerationTimeoutMs, parseReasoningEffort } from "../shared/reasoning";

const config = { apiKey: "test", baseUrl: "https://custom.example/v1", modelId: "user-model", maxTokens: 16000 };
describe("provider-default thinking", () => {
  it("maps the dated Flash endpoint without inventing an undocumented effort setting", () => {
    expect(reasoningOptions({ ...config, baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", modelId: "deepseek-v4.1-flash-1017" }, "low"))
      .toEqual({ enable_thinking: true });
    expect(reasoningOptions({ ...config, baseUrl: 'https://api.deepseek.com/v1', modelId: "deepseek-v4.1-flash-1017" }, "low"))
      .toEqual({ thinking: { type: 'enabled' }, reasoning_effort: "low" });
  });
  it.each([config, { ...config, baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", modelId: "deepseek-v4.1-flash-1017" }])(
    "never sends an explicit thinking override in default mode", input => {
      expect(reasoningOptions(input, "default")).toEqual({});
    });
  it("preserves endpoint defaults for new sessions and absent or unknown legacy parameters", () => {
    expect([null, "default", "unrecognized"].map(parseReasoningEffort)).toEqual(["default", "default", "default"]);
    expect(parseReasoningEffort("none")).toBe("none");
    expect(parseReasoningEffort("on")).toBe("on");
    expect(parseReasoningEffort("low")).toBe("on");
  });
  it("keeps client and server deadlines aligned without increasing the explicit modes", () => {
    expect(nativeGenerationTimeoutMs("default")).toBe(1800000);
    expect(nativeGenerationTimeoutMs("on")).toBe(1800000);
    expect(nativeGenerationTimeoutMs("none")).toBe(300000);
    expect(nativeGenerationTimeoutMs("low")).toBe(1800000);
  });
});
