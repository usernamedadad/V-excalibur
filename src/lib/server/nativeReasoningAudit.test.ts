import { mkdirSync, writeFileSync } from "node:fs";
import { afterAll, afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/excalidraw/stream/route";
import { readSse } from "@/lib/excalidraw/native/sse";
import type { ApiStyle, ThinkingConfig } from "../shared/modelProtocol";

vi.mock("./rateLimit", () => ({ checkRateLimit: () => ({ allowed: true }), getRequestIp: () => "audit" }));
const ali = "https://dashscope.aliyuncs.com/compatible-mode/v1";
const maas = "https://ws-fixture.cn-beijing.maas.aliyuncs.com/compatible-mode/v1";
type Flags = Record<string, unknown>;
type Endpoint = { baseUrl: string; modelId: string; apiStyle?: ApiStyle; thinking?: ThinkingConfig; off: Flags | null; on: Flags };
const endpoints: Endpoint[] = [
  { baseUrl: maas, modelId: 'qwen3.8-max', off: { enable_thinking: false }, on: { enable_thinking: true } },
  { baseUrl: ali, modelId: 'unlisted-future-model', off: null, on: {} },
  { baseUrl: maas, modelId: 'deepseek-v4.1-flash-1017', off: { enable_thinking: false }, on: { enable_thinking: true } },
  { baseUrl: 'https://api.example.com/v1', modelId: 'private-alias-2099', off: null, on: {} },
  { baseUrl: 'https://api.deepseek.com', modelId: 'deepseek-v4-pro', off: { thinking: { type: 'disabled' } }, on: { thinking: { type: 'enabled' } } },
  { baseUrl: 'https://api.anthropic.com/v1', modelId: 'claude-sonnet-4-6', off: { thinking: { type: 'disabled' } }, on: { thinking: { type: 'adaptive' } } },
  { baseUrl: 'https://proxy.example/v1', modelId: 'custom-claude-alias', apiStyle: 'anthropic', off: null, on: {} },
  { baseUrl: 'https://dashscope.aliyuncs.com.example.com/v1', modelId: 'unknown-service-model', off: null, on: {} },
  { baseUrl: 'https://proxy.example/v1', modelId: 'new-protocol', thinking: { protocol: 'custom', on: { vendor_think: { active: true } }, off: { vendor_think: { active: false } } },
    off: { vendor_think: { active: false } }, on: { vendor_think: { active: true } } },
  { baseUrl: 'https://proxy.example/v1', modelId: 'future-qwen', thinking: { protocol: 'enable-thinking' }, off: { enable_thinking: false }, on: { enable_thinking: true } },
];
const rows: Record<string, unknown>[] = [];
const variants = endpoints.flatMap(endpoint => ([undefined, "default", "none", "on"] as const).map(effort => ({ ...endpoint, effort })));
it('stops a late ignored-off native response without saving or launching a format-repair request', async () => {
  const source = JSON.stringify({ action: 'create', title: 'fixture', note: 'fixture', elements: [
    { id: 'node', type: 'rectangle', x: 0, y: 0, width: 160, height: 80 },
  ] });
  const frames = [{ choices: [{ delta: { content: source } }] },
    { choices: [{ delta: { reasoning_content: 'PRIVATE_LATE_THOUGHT' } }] }];
  const send = vi.fn(async () => new Response(new ReadableStream({ start(controller) {
    frames.forEach(frame => controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(frame)}\n\n`)));
    controller.close();
  } })));
  vi.stubGlobal('fetch', send);
  const response = await POST(new Request('http://localhost/api/excalidraw/stream', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-autoflow-model': encodeURIComponent(JSON.stringify({
      baseUrl: ali, modelId: 'qwen3.8-max', apiKey: 'fixture',
    })) }, body: JSON.stringify({ projectId: 'fixture', runId: 'late-reasoning', mode: 'generate',
      prompt: '画图', reasoningEffort: 'none', baseRevision: '', availableLibraryItems: [] }),
  }));
  const events = []; for await (const data of readSse(response.body!)) events.push(JSON.parse(data));
  expect(send).toHaveBeenCalledTimes(1);
  expect(events.at(-1)).toMatchObject({ type: 'error' });
  expect(events.some(event => ['complete', 'generation-reset'].includes(event.type))).toBe(false);
  expect(JSON.stringify(events)).not.toContain('PRIVATE_LATE_THOUGHT');
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
afterAll(() => {
  if (process.env.WRITE_NATIVE_REASONING_AUDIT !== "1") return;
  const root = "output/research/model-protocol-2026-10-22";
  mkdirSync(root, { recursive: true });
  writeFileSync(`${root}/parameter-audit.json`, JSON.stringify({ realModelCalls: 0,
    testedLayer: "Formal POST through actual callLLMStream serialization to intercepted fetch; not provider execution",
    rows }, null, 2));
});
it.each(variants)("audits formal request $modelId / $baseUrl / $effort without model calls", async endpoint => {
  vi.stubEnv("LLM_MAX_TOKENS", "12000");
  vi.stubEnv("EXCALIDRAW_REASONING_EFFORT", endpoint.effort === "on" ? "none" : "low");
  const content = JSON.stringify({ action: "create", note: "受控参数审计", title: "fixture", elements: [
    { id: "subject", type: "rectangle", x: 0, y: 0, width: 180, height: 90 },
  ] });
  let payload: Record<string, any> = {};
  const fake = vi.fn(async (_url: unknown, init?: RequestInit) => {
    payload = JSON.parse(String(init?.body));
    if (endpoint.apiStyle === "anthropic" || endpoint.baseUrl.includes("api.anthropic.com")) return new Response(
      `event: content_block_delta\ndata: ${JSON.stringify({ delta: { type: "text_delta", text: content } })}\n\n`
      + `event: message_delta\ndata: ${JSON.stringify({ delta: { stop_reason: "end_turn" } })}\n\n`);
    return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
  });
  vi.stubGlobal("fetch", fake);
  const model = { apiKey: "zero-call-fixture-key", baseUrl: endpoint.baseUrl, modelId: endpoint.modelId, apiStyle: endpoint.apiStyle, thinking: endpoint.thinking };
  const response = await POST(new Request("http://127.0.0.1/api/excalidraw/stream", {
    method: "POST", headers: { "content-type": "application/json", "x-autoflow-model": encodeURIComponent(JSON.stringify(model)) },
    body: JSON.stringify({ projectId: "audit", runId: "audit", prompt: "画图", mode: "generate", baseRevision: "",
      availableLibraryItems: [], ...(endpoint.effort ? { reasoningEffort: endpoint.effort } : {}) }),
  }));
  expect(response.status).toBe(200);
  if (endpoint.effort === 'none' && endpoint.off === null) {
    expect(fake).not.toHaveBeenCalled();
    const events = [];
    for await (const data of readSse(response.body!)) events.push(JSON.parse(data));
    expect(events.at(-1)).toMatchObject({ type: 'error' });
    return;
  }
  expect(fake).toHaveBeenCalledTimes(1);
  const flags = Object.fromEntries(['reasoning_effort', 'enable_thinking', 'thinking_budget', 'thinking', 'reasoning', 'vendor_think']
    .filter(key => key in payload).map(key => [key, payload[key]]));
  expect(flags).toEqual(endpoint.effort === 'on' ? endpoint.on : endpoint.effort === 'none' ? endpoint.off : {});
  expect(payload.model).toBe(endpoint.modelId);
  expect(payload.max_tokens).toBe(12000);
  const events = [];
  for await (const data of readSse(response.body!)) events.push(JSON.parse(data));
  expect(events.at(-1).type).toBe('complete');
  rows.push({ host: new URL(endpoint.baseUrl).hostname, modelId: endpoint.modelId,
    requested: endpoint.effort ?? "omitted", status: response.status, upstreamRequests: fake.mock.calls.length,
    sentFlags: flags, sentMaxTokens: payload.max_tokens });
});
