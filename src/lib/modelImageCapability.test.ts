import { describe, expect, it } from "vitest";
import { isImageCapabilityRejection, isKnownTextOnlyModel } from "./modelImageCapability";

describe("single-model image capability feedback", () => {
  it("warns for known text models without claiming unknown custom models support images", () => {
    expect(isKnownTextOnlyModel("deepseek-chat")).toBe(true);
    expect(isKnownTextOnlyModel("deepseek-reasoner")).toBe(true);
    expect(isKnownTextOnlyModel("gpt-3.5-turbo")).toBe(true);
    expect(isKnownTextOnlyModel("my-custom-model")).toBe(false);
    expect(isKnownTextOnlyModel("qwen3-vl-plus")).toBe(false);
    expect(isKnownTextOnlyModel("deepseek-v4.1-flash")).toBe(false);
  });
  it("only translates explicit capability errors, not malformed images or service errors", () => {
    expect(isImageCapabilityRejection(400, "This model does not support image inputs")).toBe(true);
    expect(isImageCapabilityRejection(422, "image_url is not supported by this model")).toBe(true);
    expect(isImageCapabilityRejection(400, "模型不支持图片输入")).toBe(true);
    expect(isImageCapabilityRejection(401, "unsupported image")).toBe(false);
    expect(isImageCapabilityRejection(429, "image rate exceeded")).toBe(false);
    expect(isImageCapabilityRejection(400, "Invalid image format")).toBe(false);
    expect(isImageCapabilityRejection(400, "Unsupported image format")).toBe(false);
  });
});
