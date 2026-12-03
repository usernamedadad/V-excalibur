import { expect, it, vi } from 'vitest';
import { outputLimitSender, retryOutputLimit } from './outputLimitFallback';
import { callLLMStream, callLLMText } from './aiService';
import { afterEach } from 'vitest';

afterEach(() => vi.unstubAllGlobals());
it.each([
  ['The maximum tokens you requested exceeds the model limit of 4096.', 4096],
  ['This model supports at most 16384 completion tokens', 16384],
  ['max_tokens: 200000 > 64000, which is the maximum allowed', 64000],
  ['max_tokens: expected a value <= 32768', 32768],
  ['Range of max_tokens should be [1, 8192]', 8192],
  ["maximum context length is 64000 tokens, 6000 in the messages", 56976],
])('adapts explicit rejection %s', (detail, expected) => {
  expect(retryOutputLimit(400, detail, 100000)).toBe(expected);
});
it.each([401, 403, 429, 500])('does not retry HTTP %s even if its text mentions output', status => {
  expect(retryOutputLimit(status, 'Range of max_tokens should be [1, 8192]', 64000)).toBeUndefined();
});
it.each(['invalid api key', 'temperature must be lower than 2', 'max_tokens is unsupported',
  'maximum context length is 64000 tokens', 'Range of max_tokens should be [1, 512]'])('does not guess after %s', detail => {
  expect(retryOutputLimit(400, detail, 64000)).toBeUndefined();
});
it('retries at most once across compatibility sends and preserves thinking parameters', async () => {
  const limits: unknown[] = [];
  const params = { enable_thinking: true };
  const send = vi.fn(async (parameters, limit) => {
    expect(parameters).toEqual(params); limits.push(limit);
    return new Response('Range of max_tokens should be [1, 8192]', { status: 400 });
  });
  const wrapped = outputLimitSender(64000, new AbortController().signal, send);
  await wrapped(params); await wrapped(params);
  expect(limits).toEqual([64000, 8192, 8192]);
});
it('does not lower output below a fixed thinking allowance', async () => {
  const send = vi.fn(async () => new Response('Range of max_tokens should be [1, 4096]', { status: 400 }));
  await outputLimitSender(64000, new AbortController().signal, send)({ thinking: { type: 'enabled', budget_tokens: 4096 } });
  expect(send).toHaveBeenCalledTimes(1);
});
it('does not reset the length retry after an outer transport retry', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response('Range of max_tokens should be [1, 8192]', { status: 400 }))
    .mockResolvedValueOnce(new Response('temporary failure', { status: 500 }))
    .mockResolvedValueOnce(new Response('Range of max_tokens should be [1, 4096]', { status: 400 }));
  vi.stubGlobal('fetch', fetchMock);
  await expect(callLLMText([{ role: 'user', content: 'fixture' }], {
    baseUrl: 'https://api.example/v1', modelId: 'fixture', apiKey: 'not-real', maxTokens: 64000,
  }, { useProviderOutputLimit: true, transportAttempts: 2 })).rejects.toThrow();
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).max_tokens)).toEqual([64000, 8192, 8192]);
});
it('stops before a retry if cancelled while receiving the error', async () => {
  const controller = new AbortController();
  const send = vi.fn(async () => {
    controller.abort();
    return new Response('Range of max_tokens should be [1, 8192]', { status: 400 });
  });
  await expect(outputLimitSender(64000, controller.signal, send)({})).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
});
it.each([false, true])('uses the adapted budget in the real service transport (stream=%s)', async stream => {
  const config = { baseUrl: 'https://api.example/v1', modelId: 'fixture', apiKey: 'not-real', maxTokens: 64000 };
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response('Range of max_tokens should be [1, 8192]', { status: 400 }))
    .mockResolvedValueOnce(new Response(stream ? 'data: [DONE]\n\n' : JSON.stringify({ choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }] })));
  vi.stubGlobal('fetch', fetchMock);
  const messages = [{ role: 'user' as const, content: 'fixture' }];
  if (stream) {
    const body = await callLLMStream(messages, config, { useProviderOutputLimit: true });
    await new Response(body).text();
  } else await callLLMText(messages, config, { useProviderOutputLimit: true });
  const payloads = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
  expect(payloads.map(payload => payload.max_tokens)).toEqual([64000, 8192]);
  expect(payloads.every(payload => payload.enable_thinking === undefined && payload.thinking === undefined)).toBe(true);
});
