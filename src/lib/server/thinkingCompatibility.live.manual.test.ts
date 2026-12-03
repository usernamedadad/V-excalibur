import { loadEnvFile } from 'node:process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { callLLMStream } from './aiService';
import { resolveLlmConfig } from './requestModelConfig';
import { POST } from '@/app/api/excalidraw/stream/route';
import { readSse } from '@/lib/excalidraw/native/sse';
import { createServer, type ServerResponse } from 'node:http';

async function forwardBody(body: ReadableStream<Uint8Array> | null, response: ServerResponse) {
  if (!body) return;
  const reader = body.getReader();
  try {
    let chunk = await reader.read();
    while (!chunk.done) {
      if (!response.destroyed) response.write(chunk.value);
      chunk = await reader.read();
    }
  } finally { reader.releaseLock(); }
}

it.skipIf(process.env.RUN_THINKING_COMPAT_LIVE !== '1')('verifies actual off/on and a formal off generation with Flash 1017', async () => {
  loadEnvFile('.env.local');
  const model = { baseUrl: process.env.LLM_BASE_URL!, apiKey: process.env.LLM_API_KEY!, modelId: 'deepseek-v4.1-flash-1017' };
  const header = encodeURIComponent(JSON.stringify(model));
  const config = resolveLlmConfig(new Request('http://localhost/api/excalidraw/stream', { headers: { 'x-autoflow-model': header } }));
  const original = globalThis.fetch, requests: Record<string, unknown>[] = [], rows: Record<string, unknown>[] = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.origin !== new URL(model.baseUrl).origin) throw new Error('Live probe must stay on the configured provider');
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      if (body.model !== model.modelId) throw new Error('Only the user-authorized Flash 1017 model may be tested');
      requests.push({ model: body.model, flags: Object.fromEntries(['enable_thinking', 'thinking', 'reasoning_effort', 'reasoning']
        .filter(key => key in body).map(key => [key, body[key]])), maxTokens: body.max_tokens });
    }
    return original(input, init);
  };
  try {
    for (const effort of ['none', 'on'] as const) {
      const start = Date.now();
      const stream = await callLLMStream([{ role: 'user', content: '计算 137×249−83×117。只回答最终整数。' }], config,
        { reasoningEffort: effort, maxTokens: 4096, includeUsage: true, timeoutMs: 120000 });
      let reasoningChars = 0, content = '', finishReason: unknown, usage: Record<string, any> | undefined;
      for await (const raw of readSse(stream)) {
        if (raw === '[DONE]') continue;
        const frame = JSON.parse(raw), choice = frame.choices?.[0];
        reasoningChars += typeof choice?.delta?.reasoning_content === 'string' ? choice.delta.reasoning_content.length : 0;
        content += typeof choice?.delta?.content === 'string' ? choice.delta.content : '';
        if (choice?.finish_reason) finishReason = choice.finish_reason;
        if (frame.usage) usage = frame.usage;
      }
      rows.push({ effort, elapsedMs: Date.now() - start, reasoningChars, contentChars: content.length, correct: content.includes('24402'),
        finishReason, completionTokens: usage?.completion_tokens, reasoningTokens: usage?.completion_tokens_details?.reasoning_tokens });
      if (effort === 'none') {
        expect(finishReason).toBe('stop'); expect(content.length).toBeGreaterThan(0); expect(reasoningChars).toBe(0);
        if (usage?.completion_tokens_details?.reasoning_tokens !== undefined) expect(usage.completion_tokens_details.reasoning_tokens).toBe(0);
      }
      else expect(reasoningChars).toBeGreaterThan(0);
    }
    const start = Date.now();
    const response = await POST(new Request('http://localhost/api/excalidraw/stream', { method: 'POST',
      headers: { 'x-autoflow-model': header, 'content-type': 'application/json' }, body: JSON.stringify({
        projectId: 'live-switch-audit', runId: 'off', mode: 'generate', baseRevision: '', reasoningEffort: 'none', availableLibraryItems: [],
        prompt: '画一个圆角矩形，文字“API验证”。仅一个主体，不用素材或连线。',
      }) }));
    let complete = false, reasoningChars = 0, records = 0, error: string | undefined;
    for await (const raw of readSse(response.body!)) {
      const event = JSON.parse(raw);
      if (event.type === 'complete') complete = true;
      if (event.type === 'reasoning-delta') reasoningChars += event.text.length;
      if (event.type === 'record') records++;
      if (event.type === 'error') error = event.message;
    }
    rows.push({ effort: 'none', formalGeneration: true, elapsedMs: Date.now() - start, complete, records, reasoningChars, error });
    expect(error).toBeUndefined(); expect(complete).toBe(true); expect(reasoningChars).toBe(0);
  } finally {
    globalThis.fetch = original;
    const root = 'output/research/thinking-compatibility-2026-10-22';
    mkdirSync(root, { recursive: true });
    const report = JSON.stringify({ model: model.modelId, host: new URL(model.baseUrl).hostname,
      realModelCalls: requests.length, requests, rows }, null, 2);
    writeFileSync(`${root}/probe-${Date.now()}.json`, report);
    writeFileSync(`${root}/live-verification.json`, report);
  }
}, 240000);

it.skipIf(process.env.RUN_THINKING_COMPAT_LIVE !== '1')('closes thinking through an unknown proxy alias backed by the actual Flash 1017 provider', async () => {
  loadEnvFile('.env.local');
  const provider = process.env.LLM_BASE_URL!, key = process.env.LLM_API_KEY!;
  const original = globalThis.fetch, requests: Record<string, unknown>[] = [];
  const alias = 'private-model-alias';
  const server = createServer(async (request, response) => {
    const controller = new AbortController();
    response.on('close', () => { if (!response.writableEnded) controller.abort(); });
    try {
      if (request.headers.authorization !== 'Bearer isolated-live-bridge') throw new Error('Unexpected bridge credential');
      let text = '';
      for await (const chunk of request) text += chunk;
      const path = request.url === '/v1/models' ? '/models' : '/chat/completions';
      const payload = text ? JSON.parse(text) : undefined;
      if (payload) {
        expect(payload.model).toBe(alias);
        // A normal gateway alias mapping; thinking fields and actual responses are forwarded untouched.
        payload.model = 'deepseek-v4.1-flash-1017';
        requests.push({ actualModel: payload.model, flags: Object.fromEntries(['thinking', 'reasoning_effort', 'enable_thinking', 'reasoning']
          .filter(field => field in payload).map(field => [field, payload[field]])) });
      }
      const upstream = await original(`${provider.replace(/\/$/, '')}${path}`, { method: request.method,
        headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: payload ? JSON.stringify(payload) : undefined, signal: controller.signal });
      response.writeHead(upstream.status, { 'content-type': upstream.headers.get('content-type') || 'application/json' });
      await forwardBody(upstream.body, response);
      response.end();
    } catch { if (!response.destroyed) { response.writeHead(502); response.end('Live bridge failed'); } }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Bridge failed to start');
  const startedAt = Date.now();
  let reasoningChars = 0, contentChars = 0, finishReason: unknown, error: string | undefined;
  try {
    const stream = await callLLMStream([{ role: 'user', content: '只回答一个词：你好。' }], {
      apiKey: 'isolated-live-bridge', baseUrl: `http://127.0.0.1:${address.port}/v1`, modelId: alias, maxTokens: 4096,
    }, { reasoningEffort: 'none', timeoutMs: 120000 });
    for await (const raw of readSse(stream)) {
      if (raw === '[DONE]') continue;
      const choice = JSON.parse(raw).choices?.[0];
      reasoningChars += typeof choice?.delta?.reasoning_content === 'string' ? choice.delta.reasoning_content.length : 0;
      contentChars += typeof choice?.delta?.content === 'string' ? choice.delta.content.length : 0;
      if (choice?.finish_reason) finishReason = choice.finish_reason;
    }
    expect(finishReason).toBe('stop'); expect(reasoningChars).toBe(0); expect(contentChars).toBeGreaterThan(0);
  } catch (caught) {
    error = String(caught).replaceAll(key, '[redacted]'); throw new Error(error);
  } finally {
    server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));
    const root = 'output/research/thinking-compatibility-2026-10-22';
    mkdirSync(root, { recursive: true });
    writeFileSync(`${root}/real-proxy-verification.json`, JSON.stringify({ alias, actualModel: 'deepseek-v4.1-flash-1017',
      realModelCalls: requests.length, requests, reasoningChars, contentChars, finishReason, error, elapsedMs: Date.now() - startedAt,
      protocolChanged: requests.length > 1 }, null, 2));
  }
}, 150000);
