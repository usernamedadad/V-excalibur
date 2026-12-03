import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ recognize: vi.fn(), config: vi.fn() }));
vi.mock("@/lib/server/rateLimit", () => ({ checkRateLimit: () => ({ allowed: true }), getRequestIp: () => "test" }));
vi.mock("@/lib/server/request", () => ({ requestErrorResponse: () => null }));
vi.mock("@/lib/server/requestModelConfig", () => ({ assertLocalRequest: vi.fn(), resolveLlmConfig: mocks.config }));
vi.mock("@/lib/server/aiService", () => ({ recognizeImage: mocks.recognize }));
import { POST } from "./route";

const config = { apiKey: "dummy-test", baseUrl: "https://api.example.com/v1", modelId: "custom-vision-model", maxTokens: 4096 };
const request = () => {
  const form = new FormData();
  form.append("file", new File(["fixture"], "image.png", { type: "image/png" }));
  return new Request("http://localhost/api/recognize-image", { method: "POST", body: form });
};
beforeEach(() => { vi.clearAllMocks(); mocks.config.mockReturnValue(config); });
afterEach(() => vi.restoreAllMocks());

describe("single-model image recognition", () => {
  it("stops known text-only models before any provider call", async () => {
    mocks.config.mockReturnValue({ ...config, modelId: "deepseek-chat" });
    const response = await POST(request());
    expect(response.status).toBe(422);
    expect((await response.json()).code).toBe("IMAGE_MODEL_REQUIRED");
    expect(mocks.recognize).not.toHaveBeenCalled();
  });
  it("uses exactly the browser-configured model and does not fall back on image rejection", async () => {
    mocks.recognize.mockResolvedValue({ success: false, status: 400, message: "Model does not support image inputs" });
    const response = await POST(request());
    expect(response.status).toBe(422);
    expect((await response.json()).message).toContain("视觉模型");
    expect(mocks.recognize).toHaveBeenCalledOnce();
    expect(mocks.recognize.mock.calls[0][2]).toBe(config);
  });
  it("keeps unrelated provider failures distinct", async () => {
    mocks.recognize.mockResolvedValue({ success: false, status: 401, message: "API 密钥无效或已过期" });
    const response = await POST(request());
    expect(response.status).toBe(502);
    expect((await response.json()).message).toBe("API 密钥无效或已过期");
  });
});
