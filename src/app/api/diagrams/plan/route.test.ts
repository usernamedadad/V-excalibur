import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/rateLimit", () => ({
  checkRateLimit: () => ({ allowed: true }), getRequestIp: () => "127.0.0.1",
}));
vi.mock("@/lib/server/requestModelConfig", () => ({
  assertLocalRequest: vi.fn(), resolveLlmConfig: () => ({ apiKey: "test-only", baseUrl: "https://example.com/v1", modelId: "quality", maxTokens: 8192 }),
}));
vi.mock("@/lib/server/diagramPlanner", () => ({
  DiagramPlanningError: class extends Error {}, planDiagram: vi.fn(),
}));

import { planDiagram } from "@/lib/server/diagramPlanner";
import { POST } from "./route";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.mocked(planDiagram).mockReset();
});

describe("diagram planning stream", () => {
  it("shows the bounded draft before the independent quality result", async () => {
    vi.stubEnv("LLM_BASE_URL", "https://example.com/v1");
    vi.stubEnv("LLM_DRAFT_MODEL_ID", "fast");
    let resolveDraft!: (value: any) => void;
    let resolveQuality!: (value: any) => void;
    const draftResult = new Promise<any>((resolve) => { resolveDraft = resolve; });
    const qualityResult = new Promise<any>((resolve) => { resolveQuality = resolve; });
    vi.mocked(planDiagram).mockImplementation((_request, config) =>
      config.modelId === "fast" ? draftResult : qualityResult);

    const response = await POST(new Request("http://localhost/api/diagrams/plan", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: "画一个流程图" }),
    }));
    expect(planDiagram).toHaveBeenCalledTimes(2);
    const draftDocument = { semantic: { nodes: [{ id: "a" }] }, diagnostics: [] };
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let stream = "";
    resolveDraft({ document: draftDocument });
    while (!stream.includes("event: draft\n")) {
      const chunk = await reader.read();
      expect(chunk.done).toBe(false);
      stream += decoder.decode(chunk.value);
    }
    resolveQuality({ document: draftDocument, attempts: 1, capabilities: {}, timing: { planningMs: 100 } });
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      stream += decoder.decode(chunk.value);
    }
    expect(stream).toContain("event: draft\n");
    expect(stream).toContain("event: budget\n");
    expect(stream.indexOf("event: draft\n")).toBeLessThan(stream.indexOf("event: complete\n"));
    expect(vi.mocked(planDiagram).mock.calls[0][2]?.repairBudget).toMatchObject({ maxAttempts: 1 });
    expect(vi.mocked(planDiagram).mock.calls[1][2]?.repairBudget).toMatchObject({ modelTimeoutMs: 180_000 });
  });
});
