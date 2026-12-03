import { afterEach, expect, it, vi } from 'vitest';
import { callLLMStream, callLLMText } from './aiService';
import { reasoningOptions } from './reasoningOptions';
import { modelApiStyle, thinkingParametersSchema, type ThinkingConfig } from '../shared/modelProtocol';

const config = { apiKey: 'fixture', baseUrl: 'https://proxy.example/v1', modelId: 'future/arbitrary-model-2099', maxTokens: 12000 };
afterEach(() => vi.unstubAllGlobals());

it.each([
  ['reasoning-effort', { reasoning_effort: 'medium' }, { reasoning_effort: 'none' }],
  ['enable-thinking', { enable_thinking: true }, { enable_thinking: false }],
  ['deepseek', { thinking: { type: 'enabled' } }, { thinking: { type: 'disabled' } }],
  ['anthropic', { thinking: { type: 'adaptive' } }, { thinking: { type: 'disabled' } }],
  ['openrouter', { reasoning: { enabled: true } }, { reasoning: { enabled: false } }],
] as const)('maps %s without inspecting model names', (protocol, on, off) => {
  const input = { ...config, thinking: { protocol } };
  expect(reasoningOptions(input, 'on')).toEqual(on);
  expect(reasoningOptions(input, 'none')).toEqual(off);
  expect(reasoningOptions(input, 'default')).toEqual({});
});

it('never silently converts a saved empty override into a guessed setting', () => {
  const thinking: ThinkingConfig = { protocol: 'custom', on: {}, off: {} };
  expect(reasoningOptions({ ...config, thinking }, 'on')).toEqual({});
  expect(reasoningOptions({ ...config, thinking }, 'none')).toEqual({});
});

it.each(['stream', 'text'] as const)('preserves custom Anthropic proxy parameters and structured format for %s', async mode => {
  const fetchMock = vi.fn(async () => mode === 'stream' ? new Response('') : new Response(JSON.stringify({
    content: [{ type: 'text', text: 'OK' }], stop_reason: 'end_turn',
  })));
  vi.stubGlobal('fetch', fetchMock);
  const thinking: ThinkingConfig = { protocol: 'custom',
    on: { thinking: { type: 'adaptive' }, output_config: { effort: 'high' } },
    off: { thinking: { type: 'disabled' } } };
  const input = { ...config, apiStyle: 'anthropic' as const, thinking };
  const options = { reasoningEffort: 'on' as const, temperature: 0.1, responseFormat: { type: 'json_schema' as const,
    json_schema: { name: 'test', schema: { type: 'object' } } } };
  if (mode === 'stream') await (await callLLMStream([{ role: 'system', content: 'Rules' }], input, options)).cancel();
  else expect((await callLLMText([{ role: 'system', content: 'Rules' }], input, options)).content).toBe('OK');
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  const payload = JSON.parse(String(init.body));
  expect(url).toBe('https://proxy.example/v1/messages');
  expect(init.headers).toMatchObject({ 'x-api-key': 'fixture' });
  expect(payload).toMatchObject({ model: config.modelId, system: 'Rules', thinking: { type: 'adaptive' },
    output_config: { effort: 'high', format: { type: 'json_schema', schema: { type: 'object' } } } });
  expect(payload.temperature).toBeUndefined();
  expect(payload.providerParameters).toBeUndefined();
});

it.each(['model', 'messages', 'max_tokens', 'max_output_tokens', 'response_format', 'stream', 'headers'])(
  'rejects a custom override of %s', field => expect(thinkingParametersSchema.safeParse({ [field]: 'override' }).success).toBe(false));
it('rejects prototype keys, excessive nesting, oversized values and format replacement', () => {
  for (const invalid of [JSON.parse('{"__proto__":{}}'), { thinking: JSON.parse('{"constructor":{}}') },
    { a: { b: { c: { d: { e: true } } } } }, { x: 'a'.repeat(2049) }, { output_config: { format: {} } },
    { output_config: null }, { output_config: false }]) {
    expect(thinkingParametersSchema.safeParse(invalid).success).toBe(false);
  }
});
it('uses explicit transport before hostname and does not mistake a lookalike URL for Anthropic', () => {
  expect(modelApiStyle({ ...config, apiStyle: 'anthropic' })).toBe('anthropic');
  expect(modelApiStyle({ baseUrl: 'https://api.anthropic.com.attacker.example/v1' })).toBe('openai');
  expect(modelApiStyle({ baseUrl: 'https://api.anthropic.com/v1', apiStyle: 'openai' })).toBe('openai');
});
it.each(['vendor/qwen-future-snapshot', 'vendor/deepseek-future-snapshot',
  'vendor/claude-future-snapshot', 'unlisted-future-model'])('does not guess controls for %s on an unknown proxy', modelId => {
  const input = { ...config, modelId };
  expect(reasoningOptions(input, 'on')).toEqual({});
  expect(() => reasoningOptions(input, 'none')).toThrow('尚未确认');
  expect(reasoningOptions(input, 'default')).toEqual({});
});
it('prefers an aggregator protocol over a model family hint', () => {
  expect(reasoningOptions({ ...config, baseUrl: 'https://openrouter.ai/api/v1', modelId: 'openai/gpt-6-luna' }, 'none'))
    .toEqual({ reasoning: { enabled: false } });
});
it('forwards actual Anthropic thinking deltas without mixing them into diagram text', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(
    'event: content_block_delta\ndata: {"delta":{"type":"thinking_delta","thinking":"fixture reasoning"}}\n\n'
    + 'event: content_block_delta\ndata: {"delta":{"type":"text_delta","text":"scene body"}}\n\n')));
  const stream = await callLLMStream([], { ...config, apiStyle: 'anthropic' }, { reasoningEffort: 'on' });
  const text = await new Response(stream).text();
  expect(text).toContain('"reasoning_content":"fixture reasoning"');
  expect(text).toContain('"content":"scene body"');
  expect(text).not.toContain('"content":"fixture reasoning"');
});
it('still rejects empty model output in real generation calls', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ choices: [{
    message: { content: '' }, finish_reason: 'length',
  }] }))));
  await expect(callLLMText([], config)).rejects.toThrow('空内容');
});
