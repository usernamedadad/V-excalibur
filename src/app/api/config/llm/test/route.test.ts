import { afterEach, expect, it, vi } from 'vitest';
import { POST } from './route';

vi.mock('@/lib/server/rateLimit', () => ({ checkRateLimit: () => ({ allowed: true }), getRequestIp: () => 'fixture' }));
afterEach(() => vi.unstubAllGlobals());
const config = { apiKey: 'fixture', baseUrl: 'https://proxy.example/v1', modelId: 'unlisted-model',
  apiStyle: 'anthropic', thinking: { protocol: 'custom', on: { thinking: { type: 'adaptive' } }, off: { thinking: { type: 'disabled' } } } };

it.each(['body', 'header'] as const)('honors custom transport from the %s without forcing off during connection tests', async source => {
  const fake = vi.fn(async () => new Response(JSON.stringify({ content: [{ type: 'text', text: 'OK' }], stop_reason: 'end_turn' })));
  vi.stubGlobal('fetch', fake);
  const response = await POST(new Request('http://localhost/api/config/llm/test', { method: 'POST',
    headers: source === 'header' ? { 'x-autoflow-model': encodeURIComponent(JSON.stringify(config)) } : {},
    body: JSON.stringify(source === 'body' ? config : { baseUrl: config.baseUrl, modelId: config.modelId }) }));
  expect(response.status).toBe(200);
  const [url, init] = fake.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('https://proxy.example/v1/messages');
  const payload = JSON.parse(String(init.body));
  expect(payload.model).toBe('unlisted-model');
  expect(payload.thinking).toBeUndefined();
  expect(payload.reasoning_effort).toBeUndefined();
});
it('rejects reserved body overrides before making a provider request', async () => {
  const fake = vi.fn(); vi.stubGlobal('fetch', fake);
  const response = await POST(new Request('http://localhost/api/config/llm/test', { method: 'POST', body: JSON.stringify({
    ...config, thinking: { protocol: 'custom', on: { model: 'override' }, off: {} },
  }) }));
  expect(response.status).toBe(400);
  expect(fake).not.toHaveBeenCalled();
});
it('reports a bounded, empty-on-length reply as connected without forcing thinking off', async () => {
  const fake = vi.fn(async () => new Response(JSON.stringify({ choices: [{
    message: { content: '', reasoning_content: 'fixture' }, finish_reason: 'length',
  }] })));
  vi.stubGlobal('fetch', fake);
  const response = await POST(new Request('http://localhost/api/config/llm/test', { method: 'POST',
    body: JSON.stringify({ ...config, apiStyle: 'openai' }) }));
  expect(response.status).toBe(200);
});

it('uses a pasted full endpoint without appending it twice', async () => {
  const fake = vi.fn<(url: unknown) => Promise<Response>>(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }] })));
  vi.stubGlobal('fetch', fake);
  const response = await POST(new Request('http://localhost/api/config/llm/test', { method: 'POST',
    body: JSON.stringify({ ...config, apiStyle: 'openai', baseUrl: 'https://proxy.example/v1/chat/completions/' }) }));
  expect(response.status).toBe(200);
  expect(fake.mock.calls[0][0]).toBe('https://proxy.example/v1/chat/completions');
});

it('aborts the upstream probe when the user closes settings', async () => {
  const controller = new AbortController();
  let upstreamSignal: AbortSignal | null | undefined;
  const fake = vi.fn(async (_url: unknown, init?: RequestInit) => {
    upstreamSignal = init?.signal;
    controller.abort();
    upstreamSignal?.throwIfAborted();
    throw new Error('Probe should have been aborted');
  });
  vi.stubGlobal('fetch', fake);
  await POST(new Request('http://localhost/api/config/llm/test', { method: 'POST', signal: controller.signal,
    body: JSON.stringify(config) }));
  expect(upstreamSignal?.aborted).toBe(true);
  expect(fake).toHaveBeenCalledTimes(1);
});
