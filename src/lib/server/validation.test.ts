import { describe, expect, it } from "vitest";
import { diagramPlanRequestSchema, isPrivateNetworkAddress, parseExternalHttpUrl, validateLlmBaseUrl } from "./validation";

it.each([
  ['https://provider.example/v1/chat/completions///', 'https://provider.example/v1'],
  ['https://provider.example/gateway/v1/messages', 'https://provider.example/gateway/v1'],
  ['https://provider.example/custom/v2/', 'https://provider.example/custom/v2'],
])('accepts pasted API endpoint %s without duplicating its path', (input, root) => {
  expect(validateLlmBaseUrl(input)).toBe(root);
});

describe("external source validation", () => {
  it("rejects local, private and credential-bearing URLs", () => {
    expect(parseExternalHttpUrl("http://localhost:3000/private")).toBeNull();
    expect(parseExternalHttpUrl("https://192.168.1.2/page")).toBeNull();
    expect(parseExternalHttpUrl("http://100.64.0.1/page")).toBeNull();
    expect(parseExternalHttpUrl("http://[fd00::1]/page")).toBeNull();
    expect(parseExternalHttpUrl("https://user:pass@example.com/page")).toBeNull();
    expect(isPrivateNetworkAddress("fd00::1")).toBe(true);
  });

  it("accepts ordinary public HTTP resources", () => {
    expect(parseExternalHttpUrl("https://docs.example.com/guide")?.hostname).toBe("docs.example.com");
  });
});

describe("diagramPlanRequestSchema", () => {
  it("accepts bounded user context", () => {
    const result = diagramPlanRequestSchema.safeParse({
      prompt: "根据文档生成架构图",
      preferredKind: "architecture",
      sources: [{ type: "file", name: "notes.md", content: "service A calls service B" }],
    });

    expect(result.success).toBe(true);
  });

  it("rejects a link source without a URL", () => {
    const result = diagramPlanRequestSchema.safeParse({
      prompt: "画图",
      sources: [{ type: "link", name: "docs", content: "facts" }],
    });

    expect(result.success).toBe(false);
  });
});
