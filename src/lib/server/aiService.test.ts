import { afterEach, describe, expect, it, vi } from "vitest";
import { callLLMStream, callLLMText, generateMermaid, LLMServiceError, recognizeImage } from "./aiService";
import type { LLMRuntimeConfig } from "./requestModelConfig";
import { outputTokenBudget } from "./outputTokenBudget";
import { withExperienceModelPolicy } from './experience/modelPolicy';

const config: LLMRuntimeConfig = {
  apiKey: "secret",
  baseUrl: "https://api.example.com/v1",
  modelId: "model",
  maxTokens: 4096,
};
it.each(['stream', 'text'] as const)('preserves the official OpenAI reasoning output limit in the correct field for %s', async mode => {
  const bodies:Record<string,unknown>[]=[];
  vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
    bodies.push(JSON.parse(init.body));
    return mode==='stream' ? new Response('data: [DONE]\n\n') : Response.json({choices:[{message:{content:'OK'}}]});
  }));
  for (const modelId of ['o3','o4-mini','gpt-6-luna']) {
    const model={...config,baseUrl:'https://api.openai.com/v1',modelId,maxTokens:24000};
    if(mode==='stream') await(await callLLMStream([],model,{reasoningEffort:'on',useProviderOutputLimit:true})).cancel();
    else await callLLMText([],model,{reasoningEffort:'on',useProviderOutputLimit:true});
  }
  expect(bodies).toHaveLength(3);
  expect(bodies.every(body=>body.max_completion_tokens===24000&&!('max_tokens' in body))).toBe(true);
});

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
it('sends the full 36000-token budget for shared Qwen4-Max thinking', async () => {
  const request=vi.fn().mockResolvedValue(new Response('data: [DONE]\n\n'));
  vi.stubGlobal('fetch',request);
  const model={...config,baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1',modelId:'qwen4-max',maxTokens:36000};
  const stream=await withExperienceModelPolicy(()=>callLLMStream([{role:'user',content:'Draw a diagram'}],model,
    {maxTokens:36000,reasoningEffort:'on',useProviderOutputLimit:true}),undefined,false,async()=>1,undefined,{fixedThinking:'low'});
  await stream.cancel();
  const payload=JSON.parse(request.mock.calls[0][1].body);
  expect(payload).toMatchObject({model:'qwen4-max',max_tokens:36000,enable_thinking:true,reasoning_effort:'low'});
  expect(request).toHaveBeenCalledTimes(1);
});
it.each(['https://dashscope.aliyuncs.com/compatible-mode/v1','https://api.deepseek.com/v1','https://custom.example/v1'])(
  'keeps %s defaults and accepts streamed thinking without compatibility retries',async baseUrl=>{
    const request=vi.fn().mockImplementation(async()=>new Response('data: {"choices":[{"delta":{"reasoning_content":"planning"}}]}\n\ndata: [DONE]\n\n'));
    vi.stubGlobal('fetch',request);
    const stream=await callLLMStream([],{...config,baseUrl},{reasoningEffort:'default',useProviderOutputLimit:true});
    expect(await new Response(stream).text()).toContain('planning');
    expect(request).toHaveBeenCalledTimes(1);
    const payload=JSON.parse(request.mock.calls[0][1].body);
    for(const key of ['thinking','enable_thinking','reasoning','reasoning_effort'])expect(payload).not.toHaveProperty(key);
  });
it('allows image thinking to use the endpoint output limit while keeping shared requests bounded',async()=>{
  const request=vi.fn().mockImplementation(async()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{"ok":true}'}}]}),{status:200}));
  vi.stubGlobal('fetch',request);
  await callLLMText([{role:'user',content:'image'}],config,{reasoningEffort:'on',useProviderOutputLimit:true});
  expect(JSON.parse(request.mock.calls[0][1].body).max_tokens).toBe(4096);
  await withExperienceModelPolicy(()=>callLLMText([{role:'user',content:'image'}],config,{reasoningEffort:'on',useProviderOutputLimit:true}));
  expect(JSON.parse(request.mock.calls[1][1].body).max_tokens).toBeLessThanOrEqual(config.maxTokens);
});

describe("Mermaid generation preferences", () => {
  it("uses one bounded call for both the title and selected detail level", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [
      { message: { content: '%% AutoFlow title: "Workflow"\nflowchart TD\nA --> B' } },
    ] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await generateMermaid("Draw a workflow", "LR", config, undefined, { detailLevel: "overview" });
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload.messages[0].content).toContain("当前详细程度：overview");
    expect(payload.messages[0].content).toContain("标题不是节点");
    expect(payload.max_tokens).toBe(config.maxTokens);
    expect(payload).not.toHaveProperty('enable_thinking');
    expect(payload).not.toHaveProperty('reasoning_effort');
    expect(result.data).toMatchObject({ title: "Workflow", mermaid_code: '%% AutoFlow title: "Workflow"\nflowchart TD\n%% AutoFlow colors: managed\nA --> B' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("keeps a current title and returns failure for an empty response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [
      { message: { content: '%% AutoFlow title: "Changed"\nflowchart TD\nA --> B' } },
    ] }), { status: 200 })));
    const result = await generateMermaid("Modify this", "TD", config, undefined, { currentTitle: "Keep", detailLevel: "detailed" });
    expect(result.data).toMatchObject({ title: "Keep", mermaid_code: '%% AutoFlow title: "Keep"\nflowchart TD\n%% AutoFlow colors: managed\nA --> B' });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: "" } }] }), { status: 200 })));
    expect((await generateMermaid("Draw", "TD", config)).success).toBe(false);
  });
});

describe("callLLMText", () => {
  it('reserves a shared attempt before sending any request and refuses a denied reservation',async()=>{
    const order:string[]=[];
    const fetchMock=vi.fn().mockImplementation(async()=>{order.push('fetch');return new Response(JSON.stringify({choices:[{message:{content:'ok'}}]}));});
    vi.stubGlobal('fetch',fetchMock);
    await withExperienceModelPolicy(()=>callLLMText([],config,{transportAttempts:1}),undefined,false,async()=>{order.push('reserve');});
    expect(order).toEqual(['reserve','fetch']);
    await expect(withExperienceModelPolicy(()=>callLLMText([],config,{transportAttempts:1}),undefined,false,async()=>{throw new Error('budget denied');})).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('reserves before opening a streaming model request',async()=>{
    const order:string[]=[];
    vi.stubGlobal('fetch',vi.fn().mockImplementation(async()=>{order.push('fetch');return new Response('data: [DONE]\n\n');}));
    const stream=await withExperienceModelPolicy(()=>callLLMStream([],config,{reasoningEffort:'default'}),undefined,false,async()=>{order.push('reserve');});
    expect(order).toEqual(['reserve','fetch']);await stream.cancel();
  });
  it('meters image preparation, bounds output and excludes only server-prepared image bytes from the text budget',async()=>{
    vi.stubEnv('LLM_MAX_TOKENS','131072');
    const usage=vi.fn().mockResolvedValue(undefined);
    const fetchMock=vi.fn().mockResolvedValue(new Response(JSON.stringify({usage:{prompt_tokens:401,completion_tokens:20},choices:[{finish_reason:'stop',message:{content:'{}'}}]})));
    vi.stubGlobal('fetch',fetchMock);
    const messages=[{role:'user' as const,content:[{type:'image_url' as const,image_url:{url:'data:image/png;base64,'+'a'.repeat(200000)}},{type:'text' as const,text:'Read the diagram'}]}];
    await withExperienceModelPolicy(()=>callLLMText(messages,{...config,maxTokens:131072},{maxTokens:100000,transportAttempts:1}),usage,true,async()=>1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).max_tokens).toBe(16000);
    expect(usage).toHaveBeenCalledExactlyOnceWith(401,20,{attempt:1,complete:true});
    await expect(withExperienceModelPolicy(()=>callLLMText([{role:'user',content:'x'.repeat(131073)}],config),usage,true)).rejects.toThrow('超过共享模型处理范围');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it.each(['on', 'default'] as const)('retains defaults for non-streaming unknown model intent %s', async effort => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: '{}' } }] })));
    vi.stubGlobal('fetch', fetchMock);
    await callLLMText([], { ...config, modelId: 'unlisted-user-model' }, { reasoningEffort: effort, transportAttempts: 1 });
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload.model).toBe('unlisted-user-model');
    expect(payload.reasoning_effort).toBeUndefined();
    expect(payload.providerParameters).toBeUndefined();
  });
  it.each([12000, 6000])("retains the bounded reasoning-plan allocation in the actual payload at ceiling %s", async ceiling => {
    vi.stubEnv("LLM_MAX_TOKENS", "12000");
    vi.stubEnv("LLM_MODEL_OUTPUT_LIMITS", "{}");
    vi.stubEnv("LLM_MODEL_PLANNING_FLOORS", "{}");
    const modelId = "deepseek-v4.1-flash";
    const maxTokens = outputTokenBudget({ modelId, ceiling, inputChars: 0, task: "diagram-plan" });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ finish_reason: "stop", message: { content: '{"ok":true}' } }],
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await callLLMText([], { ...config, modelId, maxTokens: ceiling }, { maxTokens, transportAttempts: 1 });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).max_tokens).toBe(ceiling);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it.each(["https://api.example.com/v1", "https://api.anthropic.com/v1"])("clamps actual payloads for %s", async (baseUrl) => {
    vi.stubEnv("LLM_MAX_TOKENS", "4096");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ finish_reason: "length", message: { content: "partial" } }],
      content: [{ type: "text", text: "partial" }], stop_reason: "max_tokens",
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await callLLMText([{ role: "user", content: "draw" }],
      { ...config, baseUrl, maxTokens: 999999 }, { maxTokens: 999999 });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).max_tokens).toBe(4096);
    expect(result.finishReason).toBe(baseUrl.includes("anthropic") ? "max_tokens" : "length");
  });
  it("clamps streaming payloads and keeps cancellation supported", async () => {
    vi.stubEnv("LLM_MAX_TOKENS", "4096");
    const fetchMock = vi.fn().mockResolvedValue(new Response("data: [DONE]\n\n"));
    vi.stubGlobal("fetch", fetchMock);
    const stream = await callLLMStream([], { ...config, maxTokens: 999999 }, { maxTokens: 999999 });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).max_tokens).toBe(4096);
    await stream.cancel();
  });
  it.each([401,403,429])('retains streaming HTTP status %s so generation does not retry terminal failures',async status=>{
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('denied',{status})));
    await expect(callLLMStream([],config)).rejects.toMatchObject({status});
  });
  it("uses JSON mode and requests usage only on a known supporting stream endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("data: [DONE]\n\n"));
    vi.stubGlobal("fetch", fetchMock);
    const stream = await callLLMStream([], { ...config, baseUrl: "https://api.deepseek.com", modelId: "deepseek-v4-pro" },
      { responseFormat: { type: "json_object" }, includeUsage: true, reasoningEffort: "low" });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ response_format: { type: "json_object" },
      stream_options: { include_usage: true }, reasoning_effort: "low" });
    await stream.cancel();
    const generic = await callLLMStream([], config, { includeUsage: true });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).stream_options).toBeUndefined();
    await generic.cancel();
  });
  it.each(['future-snapshot', 'private-alias', 'unlisted-service-model'])("rejects an unverified off control without contacting the model: %s", async modelId => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('data: [DONE]\n\n'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(callLLMStream([], { ...config, modelId }, { reasoningEffort: 'none' })).rejects.toThrow('尚未确认');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([429, 503])("does not hide HTTP %s retries inside a single planning call", async (status) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("temporarily unavailable", { status }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(callLLMText([{ role: "user", content: "draw" }], config, { transportAttempts: 1 }))
      .rejects.toBeInstanceOf(LLMServiceError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(['https://dashscope.aliyuncs.com/compatible-mode/v1', 'https://ws-example.cn-beijing.maas.aliyuncs.com/compatible-mode/v1'])(
    'does not assume an unknown alias supports the service thinking controls at %s', async baseUrl => {
      const fetchMock = vi.fn().mockResolvedValue(new Response('data: [DONE]\n\n'));
      vi.stubGlobal('fetch', fetchMock);
      const stream = await callLLMStream([], { ...config, baseUrl, modelId: 'a-future-alias' }, { reasoningEffort: 'on' });
      expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ model: 'a-future-alias' });
      expect(JSON.parse(fetchMock.mock.calls[0][1].body).enable_thinking).toBeUndefined();
      expect(JSON.parse(fetchMock.mock.calls[0][1].body).reasoning_effort).toBeUndefined();
      await stream.cancel();
    });

  it.each(['qwen3.7-plus', 'qwen3.8-flash'])("retains provider defaults when the caller does not request a reasoning policy for %s", async modelId => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("data: [DONE]\n\n"));
    vi.stubGlobal("fetch", fetchMock);
    const stream = await callLLMStream([], { ...config, baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', modelId });
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload.enable_thinking).toBeUndefined();
    expect(payload.reasoning_effort).toBeUndefined();
    await stream.cancel();
  });

  it("does not issue a request when already cancelled", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(callLLMText([], config, { signal: AbortSignal.abort() })).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes structured output options to an OpenAI-compatible endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ finish_reason: "stop", message: { content: '{"ok":true}' } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await callLLMText(
      [{ role: "user", content: "return json" }],
      config,
      { responseFormat: { type: "json_object" }, maxTokens: 1000 },
    );

    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.max_tokens).toBe(1000);
    expect(result).toEqual({ content: '{"ok":true}', finishReason: "stop" });
  });

  it("rejects a successful response without usable text", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [] }), { status: 200 })));

    await expect(callLLMText([{ role: "user", content: "hello" }], config))
      .rejects.toBeInstanceOf(LLMServiceError);
  });
});

describe("recognizeImage", () => {
  it("routes non-diagram images into the visual reconstruction path", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: "NOT_A_DIAGRAM" } }],
    }), { status: 200 })));

    expect(await recognizeImage("aGVsbG8=", "image/png", config)).toMatchObject({
      success: true, data: { format: "visual" },
    });
  });
});

it('keeps the configured BYOK budget when low thinking is selected', async () => {
  vi.stubEnv('LLM_MAX_TOKENS', '8192');
  const request = vi.fn().mockResolvedValue(new Response('data: [DONE]\n\n'));
  vi.stubGlobal('fetch', request);
  const model = { ...config, baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1', modelId:'qwen4-max', maxTokens:36000 };
  const stream = await callLLMStream([], model, { maxTokens:8192, reasoningEffort:'low', useProviderOutputLimit:true });
  await stream.cancel();
  expect(JSON.parse(request.mock.calls[0][1].body)).toMatchObject({ max_tokens:36000, reasoning_effort:'low' });
  expect(request).toHaveBeenCalledTimes(1);
});
