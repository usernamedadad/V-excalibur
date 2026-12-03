import { afterEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/excalidraw/stream/route';
import { readSse } from '@/lib/excalidraw/native/sse';
import { nativeResponseFormat } from './nativeResponseFormat';

vi.mock('./rateLimit', () => ({ checkRateLimit: () => ({ allowed: true }), getRequestIp: () => 'native-format-fixture' }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const config = { apiKey: 'fixture-secret', baseUrl: 'https://ws-fixture.cn-beijing.maas.aliyuncs.com/compatible-mode/v1', modelId: 'qwen3.8-max' };
const scene = { action: 'create', note: '包含 " 和反斜线 \\', title: '原生图稿', elements: [
  { id: 'shape', type: 'ellipse', x: 0, y: 0, width: 160, height: 80, strokeWidth: 0, strokeStyle: 'none', backgroundColor: '#e7f5ff' },
] };
const sse = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
const ending = sse({ choices: [{ delta: {}, finish_reason: 'stop' }] }) + 'data: [DONE]\n\n';
const frames = (value: unknown) => [...JSON.stringify(value)].map(content => sse({ choices: [{ delta: { content } }] })).join('');
function request(mode: 'generate' | 'edit', effort: 'default' | 'none' | 'low', endpoint = config) {
  return new Request('http://localhost/api/excalidraw/stream', { method: 'POST',
    headers: { 'content-type': 'application/json', 'x-autoflow-model': encodeURIComponent(JSON.stringify(endpoint)) },
    body: JSON.stringify({ projectId: 'fixture', runId: `${mode}-${effort}`, mode, prompt: '画一个原生图形',
      reasoningEffort: effort, baseRevision: '', availableLibraryItems: [],
      ...(mode === 'edit' ? { elements: [
        { id: 'shape', type: 'ellipse', x: 0, y: 0, width: 160, height: 80 },
        { id: 'retained', type: 'rectangle', x: 240, y: 0, width: 160, height: 80 },
      ] } : {}) }) });
}

it.each(['none', 'low'] as const)('serializes the real route schema with %s and previews before EOF', async effort => {
  vi.stubEnv('LLM_MAX_TOKENS', '12000');
  let payload: Record<string, any> = {}, finish!: () => void, upstreamFinished = false;
  const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
    payload = JSON.parse(String(init?.body));
    const encoder = new TextEncoder();
    return new Response(new ReadableStream({ start(controller) {
      controller.enqueue(encoder.encode(frames(scene)));
      finish = () => { upstreamFinished = true; controller.enqueue(encoder.encode(ending)); controller.close(); };
    } }), { headers: { 'content-type': 'text/event-stream' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  const response = await POST(request('generate', effort));
  const events: Record<string, any>[] = [];
  try {
    for await (const data of readSse(response.body!)) {
      const event = JSON.parse(data); events.push(event);
      if (event.record?.type !== 'upsert') continue;
      expect(upstreamFinished).toBe(false);
      expect(event.record.elements[0].strokeColor).toBe('transparent');
      finish();
    }
  } finally { if (!upstreamFinished) finish?.(); }
  expect(events.at(-1)?.type).toBe('complete');
  expect(events.find(event => event.record?.type === 'note')?.record.text).toBe(scene.note);
  expect(payload.response_format).toEqual(nativeResponseFormat(config, 'generate'));
  expect(payload).toMatchObject({ enable_thinking: effort !== 'none', max_tokens: 12000, stream: true, stream_options: { include_usage: true } });
  expect(payload.reasoning_effort).toBe(effort === 'low' ? 'low' : undefined);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each(['none', 'low'] as const)('permits removal-only edits with %s using existing JSON mode', async effort => {
  let payload: Record<string, any> = {};
  vi.stubGlobal('fetch', vi.fn(async (_url: unknown, init?: RequestInit) => {
    payload = JSON.parse(String(init?.body));
    return new Response(frames({ action: 'edit', note: '删除一个图形', title: '保留另一项', removeIds: ['shape'], elements: [] }) + ending);
  }));
  const events = [];
  for await (const data of readSse((await POST(request('edit', effort))).body!)) events.push(JSON.parse(data));
  expect(events.at(-1)?.type).toBe('complete');
  expect(payload.response_format).toEqual({ type: 'json_object' });
  expect(payload.enable_thinking).toBe(effort !== 'none');
  expect(payload.reasoning_effort).toBe(effort === 'low' ? 'low' : undefined);
});

it('retains existing JSON mode and provider defaults on a custom endpoint', async () => {
  let payload: Record<string, any> = {};
  vi.stubGlobal('fetch', vi.fn(async (_url: unknown, init?: RequestInit) => {
    payload = JSON.parse(String(init?.body)); return new Response(frames(scene) + ending);
  }));
  const response = await POST(request('generate', 'default', { ...config, baseUrl: 'https://api.example.com/v1' }));
  for await (const data of readSse(response.body!)) expect(JSON.parse(data).type).not.toBe('error');
  expect(payload.response_format).toEqual({ type: 'json_object' });
  expect(payload.reasoning_effort).toBeUndefined();
});

it('does not retry with a weaker mode if the provider rejects the schema', async () => {
  const fetchMock = vi.fn(async () => new Response('schema unsupported fixture-secret', { status: 400 }));
  vi.stubGlobal('fetch', fetchMock);
  const events = [];
  for await (const data of readSse((await POST(request('generate', 'none'))).body!)) events.push(JSON.parse(data));
  expect(events.at(-1)).toMatchObject({ type: 'error', message: 'HTTP 400：模型服务请求失败' });
  expect(JSON.stringify(events)).not.toContain('fixture-secret');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('still rejects an incomplete scene even when schema was requested', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(frames({ action: 'create', note: '为' }) + ending)));
  const events = [];
  for await (const data of readSse((await POST(request('generate', 'low'))).body!)) events.push(JSON.parse(data));
  expect(events.at(-1)?.type).toBe('error');
  expect(events.some(event => event.type === 'complete')).toBe(false);
});
