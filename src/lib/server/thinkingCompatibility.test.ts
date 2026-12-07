import { afterEach, expect, it, vi } from 'vitest';
import { callLLMStream, callLLMText } from './aiService';
import {withExperienceModelPolicy} from './experience/modelPolicy';

const base = { apiKey: 'fixture', baseUrl: 'https://api.openai.com/v1', modelId: 'gpt-6-luna', maxTokens: 12000 };
const frame = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
const content = () => new Response(frame({ choices: [{ delta: { content: 'OK' }, finish_reason: 'stop' }] }) + 'data: [DONE]\n\n');
const rejected = (field = 'reasoning_effort') => new Response(JSON.stringify({ error: {
  param: field, message: `Unsupported parameter: ${field}`,
} }), { status: 400 });
afterEach(() => vi.unstubAllGlobals());

it.each(['stream','text'])('enforces operator fixed low thinking even when an internal %s caller requests off',async kind=>{
  const fake=vi.fn(async()=>kind==='stream'?content():Response.json({choices:[{finish_reason:'stop',message:{content:'OK'}}]}));
  vi.stubGlobal('fetch',fake);
  const config={...base,baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1',modelId:'qwen4-max'};
  await withExperienceModelPolicy(async()=>{
    if(kind==='stream')await (await callLLMStream([],config,{reasoningEffort:'none'})).cancel();
    else await callLLMText([],config,{reasoningEffort:'none'});
  },undefined,false,undefined,undefined,{fixedThinking:'low'});
  const payload=JSON.parse(String((fake.mock.calls[0] as unknown as [string,RequestInit])[1].body));
  expect(payload).toMatchObject({enable_thinking:true,reasoning_effort:'low'});
  expect(payload).not.toHaveProperty('thinking_budget');
  expect(fake).toHaveBeenCalledTimes(1);
});

it.each([
  ['https://api.siliconflow.cn/v1', 'Pro/deepseek-ai/DeepSeek-V3.2', { enable_thinking: false }],
  ['https://api.siliconflow.com/v1', 'Qwen/Qwen3.5-32B', { enable_thinking: false }],
  ['https://api.moonshot.cn/v1', 'kimi-k2.5', { thinking: { type: 'disabled' } }],
  ['https://open.bigmodel.cn/api/paas/v4', 'glm-4.7', { thinking: { type: 'disabled' } }],
  ['https://api.z.ai/api/paas/v4', 'glm-4.6', { thinking: { type: 'disabled' } }],
] as const)('uses a confirmed service and model contract at %s', async (baseUrl, modelId, flags) => {
  const fake = vi.fn(async () => content()); vi.stubGlobal('fetch', fake);
  await (await callLLMStream([], { ...base, baseUrl, modelId }, { reasoningEffort: 'none' })).cancel();
  const [, init] = fake.mock.calls[0] as unknown as [string, RequestInit];
  expect(JSON.parse(String(init.body))).toMatchObject({ model: modelId, ...flags });
  expect(fake).toHaveBeenCalledTimes(1);
});

it('uses exact-model metadata after explicit rejection and keeps accounts isolated', async () => {
  const posts: any[] = [];
  const fake = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'gpt-6-luna', supported_parameters: ['enable_thinking'] }] });
    const payload = JSON.parse(String(init?.body)); posts.push(payload);
    if ((init?.headers as Record<string, string>).Authorization === 'Bearer other-fixture') return new Response('', { status: 401 });
    return 'enable_thinking' in payload ? content() : rejected();
  });
  vi.stubGlobal('fetch', fake);
  const config = { ...base, apiKey: 'metadata-fixture' };
  expect(await new Response(await callLLMStream([], config, { reasoningEffort: 'none' })).text()).toContain('OK');
  await (await callLLMStream([], config, { reasoningEffort: 'none' })).cancel();
  await expect(callLLMStream([], { ...config, apiKey: 'other-fixture' }, { reasoningEffort: 'none' })).rejects.toThrow('HTTP 401');
  expect(posts.map(payload => payload.enable_thinking)).toEqual([undefined, false, false, undefined]);
  expect(fake.mock.calls.filter(([url]) => url.endsWith('/models'))).toHaveLength(1);
  expect(posts.every(payload => payload.model === config.modelId)).toBe(true);
});

it('cancels an ignored off response without spending another generation to guess a switch', async () => {
  const cancelled = vi.fn(); const posts: any[] = [];
  const fake = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/models')) return new Response('', { status: 404 });
    const payload = JSON.parse(String(init?.body)); posts.push(payload);
    if ('enable_thinking' in payload) return content();
    return new Response(new ReadableStream({ start(controller) {
      controller.enqueue(new TextEncoder().encode(frame({ choices: [{ delta: { reasoning_content: 'must-not-be-exposed' } }] })));
    }, cancel: cancelled }));
  });
  vi.stubGlobal('fetch', fake);
  await expect(callLLMStream([], { ...base, apiKey: 'ignored-off-model' }, { reasoningEffort: 'none' }))
    .rejects.toThrow('未能确认关闭思考');
  expect(cancelled).toHaveBeenCalledTimes(1);
  expect(posts).toHaveLength(1);
});

it.each(['stream', 'text'] as const)('stops after bounded compatibility attempts when off is ignored in %s', async mode => {
  const posts: any[] = [];
  const fake = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/models')) return new Response('', { status: 404 });
    posts.push(JSON.parse(String(init?.body)));
    return mode === 'stream' ? new Response(frame({ choices: [{ delta: { reasoning_content: 'thinking' } }] }))
      : Response.json({ choices: [{ message: { content: 'OK', reasoning_content: 'thinking' }, finish_reason: 'stop' }] });
  });
  vi.stubGlobal('fetch', fake);
  const config = { ...base, apiKey: `ignored-all-${mode}` };
  await expect(mode === 'stream' ? callLLMStream([], config, { reasoningEffort: 'none' })
    : callLLMText([], config, { reasoningEffort: 'none' })).rejects.toThrow('未能确认关闭思考');
  expect(posts).toHaveLength(1);
  expect(posts.every(payload => ['reasoning_effort', 'enable_thinking', 'thinking', 'reasoning'].some(key => key in payload))).toBe(true);
});

it.each([401, 403, 429, 503])('does not perform compatibility retries for HTTP %s', async status => {
  const fake = vi.fn(async () => new Response('Unsupported parameter: reasoning_effort', { status }));
  vi.stubGlobal('fetch', fake);
  await expect(callLLMStream([], { ...base, apiKey: `error-${status}` }, { reasoningEffort: 'none' })).rejects.toThrow(`HTTP ${status}`);
  expect(fake).toHaveBeenCalledTimes(1);
});

it.each([
  { error: { param: 'response_format', message: 'Unsupported response_format with thinking' } },
  { error: { message: 'reasoning_effort rejected: insufficient balance' } },
])('does not reinterpret unrelated or mandatory-thinking errors as a missing parameter mapping', async error => {
  const fake = vi.fn(async () => Response.json(error, { status: 400 })); vi.stubGlobal('fetch', fake);
  await expect(callLLMStream([], { ...base, apiKey: JSON.stringify(error) }, { reasoningEffort: 'none' })).rejects.toThrow('HTTP 400');
  expect(fake).toHaveBeenCalledTimes(1);
});
it('distinguishes an explicit provider requirement from missing application compatibility', async () => {
  const fake = vi.fn(async () => Response.json({ error: { message: 'thinking cannot be disabled for this model' } }, { status: 400 }));
  vi.stubGlobal('fetch', fake);
  await expect(callLLMStream([], { ...base, apiKey: 'mandatory-thinking' }, { reasoningEffort: 'none' }))
    .rejects.toThrow('服务商明确要求该模型开启思考');
  expect(fake).toHaveBeenCalledTimes(1);
});

it('selects legacy Claude thinking before the request and fits its budget inside output', async () => {
  const bodies: any[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/models')) return new Response('', { status: 404 });
    const body = JSON.parse(String(init?.body)); bodies.push(body);
    if (body.thinking.type === 'adaptive') return Response.json({ error: {
      param: 'thinking.type', message: 'Invalid value thinking.type: allowed values enabled, disabled',
    } }, { status: 400 });
    return new Response('');
  }));
  await (await callLLMStream([], { ...base, modelId: 'claude-3-7-sonnet-20250219', apiStyle: 'anthropic' }, { reasoningEffort: 'on', maxTokens: 3000 })).cancel();
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatchObject({ thinking: { type: 'enabled', budget_tokens: 2999 }, max_tokens: 3000 });
});

it('preserves provider-default requests without detection, retries or added thinking flags', async () => {
  const fake = vi.fn(async () => content()); vi.stubGlobal('fetch', fake);
  await (await callLLMStream([], base, { reasoningEffort: 'default' })).cancel();
  const [, init] = fake.mock.calls[0] as unknown as [string, RequestInit];
  expect(JSON.parse(String(init.body)).reasoning_effort).toBeUndefined();
  expect(fake).toHaveBeenCalledTimes(1);
});
it('rejects a legacy budget that cannot fit before calling the provider', async () => {
  const send = vi.fn(); vi.stubGlobal('fetch', send);
  await expect(callLLMStream([], { ...base, apiStyle: 'anthropic', modelId: 'claude-sonnet-4-5' },
    { reasoningEffort: 'on', maxTokens: 1024 })).rejects.toThrow('至少 1025');
  expect(send).not.toHaveBeenCalled();
});
it('clips an explicitly selected legacy protocol preset without changing a user-authored override', async () => {
  const bodies: any[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url, init) => { bodies.push(JSON.parse(init.body)); return new Response(''); }));
  const config = { ...base, apiStyle: 'anthropic' as const, modelId: 'private-alias',
    thinking: { protocol: 'anthropic-legacy' as const } };
  await (await callLLMStream([], config, { reasoningEffort: 'on', maxTokens: 2000 })).cancel();
  expect(bodies[0].thinking).toEqual({ type: 'enabled', budget_tokens: 1999 });
});
it.each(['adaptive', 'legacy'] as const)('does not probe unknown proxy aliases with foreign thinking fields: %s', async kind => {
  const bodies: any[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/models')) return Response.json({ data: [{ id: `type-hint-${kind}`, supported_parameters: ['thinking'] }] });
    const body = JSON.parse(String(init?.body)); bodies.push(body);
    if (!body.thinking) return rejected();
    if (kind === 'adaptive' && body.thinking.type === 'enabled') return Response.json({ error: {
      param: 'thinking.type', message: 'Invalid value thinking.type enabled; allowed value adaptive',
    } }, { status: 400 });
    if (kind === 'legacy' && !body.thinking.budget_tokens) return Response.json({ error: {
      param: 'thinking.type', message: 'Invalid value thinking.type adaptive: use enabled with budget_tokens',
    } }, { status: 400 });
    return content();
  }));
  await expect(callLLMStream([], { ...base, baseUrl: 'https://opaque.example/v1', modelId: `type-hint-${kind}` },
    { reasoningEffort: 'on', maxTokens: 3000 })).rejects.toThrow('HTTP 400');
  expect(bodies).toHaveLength(1);
  expect(bodies[0].thinking).toBeUndefined();
});
