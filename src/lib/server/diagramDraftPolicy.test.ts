import { describe, expect, it } from "vitest";
import { resolveDiagramDraftSettings } from "./diagramDraftPolicy";

const config = {
  apiKey: "test-only", baseUrl: "https://example.com/v1", modelId: "quality-model", maxTokens: 12_000,
};

describe("diagram draft policy", () => {
  it("starts a bounded draft on the same provider without changing the quality model", () => {
    const settings = resolveDiagramDraftSettings(config, {
      LLM_BASE_URL: config.baseUrl, LLM_DRAFT_MODEL_ID: "fast-model", LLM_DRAFT_TIMEOUT_MS: "25000",
    });
    expect(settings).toMatchObject({ config: { modelId: "fast-model", baseUrl: config.baseUrl }, timeoutMs: 25_000 });
    expect(config.modelId).toBe("quality-model");
  });

  it("does not make extra calls for another provider or without an explicit draft model", () => {
    expect(resolveDiagramDraftSettings(config, { LLM_BASE_URL: "https://other.test/v1", LLM_DRAFT_MODEL_ID: "fast-model" })).toBeNull();
    expect(resolveDiagramDraftSettings(config, { LLM_BASE_URL: config.baseUrl })).toBeNull();
  });
});
