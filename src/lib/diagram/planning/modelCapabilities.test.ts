import { describe, expect, it } from "vitest";
import { detectModelCapabilities } from "./modelCapabilities";

describe("detectModelCapabilities", () => {
  it("uses JSON Schema for known OpenAI structured-output models", () => {
    const result = detectModelCapabilities("https://api.openai.com/v1", "gpt-4o");

    expect(result.provider).toBe("openai");
    expect(result.structuredOutput).toBe("json-schema");
  });

  it("uses JSON Object for compatible providers with weaker schema support", () => {
    const result = detectModelCapabilities(
      "https://dashscope.aliyuncs.com/compatible-mode/v1",
      "qwen-plus",
    );

    expect(result.provider).toBe("dashscope");
    expect(result.structuredOutput).toBe("json-object");
  });

  it("falls back conservatively for unknown compatible endpoints", () => {
    const result = detectModelCapabilities("https://llm.example.com/v1", "custom-model");

    expect(result.provider).toBe("compatible");
    expect(result.structuredOutput).toBe("prompt-only");
  });
});
