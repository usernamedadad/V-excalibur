import { afterEach, expect, it, vi } from 'vitest';
import { createMermaidResponseStream } from './mermaidResponseStream';
import { consumeMermaidStream } from '../mermaidStream';
import { generateMermaid } from './aiService';

const config = { apiKey: 'test-secret', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', modelId: 'qwen3.8-max', maxTokens: 4096 };
const encoder = new TextEncoder();
const event = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
const chunk = (content: string) => ({ choices: [{ delta: { content } }] });
const stop = { choices: [{ delta: {}, finish_reason: 'stop' }] };
const response = (values: unknown[]) => new Response(values.map(event).join(''), { headers: { 'content-type': 'text/event-stream' } });
const output = (signal = new AbortController().signal, reasoningEffort?:'none') => new Response(createMermaidResponseStream({ prompt: '画流程图',reasoningEffort }, config, signal),
  { headers: { 'content-type': 'text/event-stream' } });
afterEach(() => {vi.unstubAllGlobals();vi.useRealTimers();});

it('keeps reasoning live after 60k and accepts a large coalesced provider delta',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>response([
    {choices:[{delta:{reasoning_content:'a'.repeat(60001)}}]},
    {choices:[{delta:{reasoning_content:'latest thought'}}]},chunk('flowchart LR\nA-->B'),stop,
  ])));
  const progress:Array<{reasoning?:string}>=[];
  const result=await consumeMermaidStream(output(),new AbortController().signal,value=>progress.push(value));
  expect(result.mermaid_code).toContain('A');
  expect(progress.at(-1)?.reasoning?.length).toBe(60000);
  expect(progress.at(-1)?.reasoning).toMatch(/latest thought$/);
});

it('keeps a quiet request alive and completes on DONE without waiting for socket EOF',async()=>{
  vi.useFakeTimers();
  let source!:ReadableStreamDefaultController<Uint8Array>;
  const cancel=vi.fn();
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(new ReadableStream({start(c){source=c;},cancel}),{headers:{'content-type':'text/event-stream'}})));
  const reader=output().body!.getReader();
  expect(new TextDecoder().decode((await reader.read()).value)).toContain('started');
  await vi.advanceTimersByTimeAsync(15000);
  expect(new TextDecoder().decode((await reader.read()).value)).toBe(': waiting\n\n');
  source.enqueue(encoder.encode(event(chunk('flowchart LR\nA-->B'))+'data: [DONE]\n\n'));
  let body='';while(true){const next=await reader.read();if(next.done)break;body+=new TextDecoder().decode(next.value);}
  expect(body).toContain('"type":"complete"');expect(cancel).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('honors thinking on while preserving the configured output-token limit on BYOK', async () => {
  const fetchMock = vi.fn().mockImplementation(async () => response([
    { choices: [{ delta: { reasoning_content: 'Planning the diagram' } }] }, chunk('block-beta\ncolumns 2\na["A"]\nb["B"]'), stop,
  ]));
  vi.stubGlobal('fetch', fetchMock);
  const result = await consumeMermaidStream(new Response(createMermaidResponseStream({ prompt: '两列对比图', reasoningEffort: 'on' }, config,
    new AbortController().signal), { headers: { 'content-type': 'text/event-stream' } }), new AbortController().signal, () => {});
  expect(result.mermaid_code).toContain('block-beta');
  const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(payload.enable_thinking).toBe(true);
  expect(payload.max_tokens).toBe(config.maxTokens);
});

it('delivers real partial content before completion and keeps model, prompt, effort, temperature and token budget intact', async () => {
  let upstream!: ReadableStreamDefaultController<Uint8Array>;
  const fetchMock = vi.fn().mockResolvedValue(new Response(new ReadableStream({ start(controller) { upstream = controller; } })));
  vi.stubGlobal('fetch', fetchMock);
  const progress: string[] = [];
  const result = consumeMermaidStream(output(), new AbortController().signal, value => progress.push(value.code));
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  upstream.enqueue(encoder.encode(event(chunk('flowchart LR\nA --> B'))));
  await vi.waitFor(() => expect(progress).toContain('flowchart LR\nA --> B'));
  upstream.enqueue(encoder.encode(event(stop)));upstream.close();
  expect((await result).mermaid_code).toContain('A --> B');
  const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(payload).toMatchObject({ model: config.modelId, stream: true, temperature: .7, max_tokens: 4096 });
  expect(payload.reasoning_effort).toBeUndefined();expect(payload.enable_thinking).toBeUndefined();
  expect(payload.messages[0].content).toContain('专业的 Mermaid');
});

it('normalizes final source and current title identically to the existing non-streaming generator', async () => {
  const source = '```mermaid\nflowchart LR\nA --> B\n```';
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: source } }] })))
    .mockResolvedValueOnce(response([chunk(source), stop]));
  vi.stubGlobal('fetch', fetchMock);
  const preferences = { currentCode: 'flowchart TD\nA --> C', currentTitle: '原标题', detailLevel: 'detailed' as const };
  const old = await generateMermaid('只改关系', 'LR', config, undefined, preferences);
  const current = await consumeMermaidStream(new Response(createMermaidResponseStream({ prompt: '只改关系', direction: 'LR', ...preferences }, config,
    new AbortController().signal), { headers: { 'content-type': 'text/event-stream' } }), new AbortController().signal, () => {});
  expect(current).toEqual(old.data);
  const payloads = fetchMock.mock.calls.map(call => JSON.parse(call[1].body));
  expect(payloads[0].messages).toEqual(payloads[1].messages);
});

it('keeps editing the current diagram when drawing preferences mention creating a new one', async () => {
  const fetchMock = vi.fn().mockResolvedValue(response([chunk('flowchart LR\nA --> C'), stop]));
  vi.stubGlobal('fetch', fetchMock);
  const prompt = '把终点改成 C\n\n用户的常用绘图偏好：重新绘制一张流程图时，用从左到右的布局。';
  const currentCode = 'flowchart LR\nA --> B';
  const signal = new AbortController().signal;
  const data = await consumeMermaidStream(new Response(createMermaidResponseStream({ prompt, operation: 'edit', currentCode,
    currentTitle: '原图标题' }, config, signal), { headers: { 'content-type': 'text/event-stream' } }), signal, () => {});
  const messages = JSON.parse(fetchMock.mock.calls[0][1].body).messages;
  expect(JSON.parse(messages.at(-1).content)).toMatchObject({ currentCode, instruction: prompt });
  expect(data.title).toBe('原图标题');
});

it('does not silently accept thinking when the provider ignores off', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => response([{ choices: [{ delta: { reasoning_content: 'PRIVATE_THOUGHT' } }] }, chunk('flowchart LR\nA-->B'), stop])));
  const values: Array<{code:string;reasoning?:string}> = [];
  await expect(consumeMermaidStream(output(undefined,'none'), new AbortController().signal, value => values.push(value)))
    .rejects.toThrow('未能确认关闭思考');
  expect(JSON.stringify(values)).not.toContain('PRIVATE_THOUGHT');
});

it.each(['length', 'max_tokens', 'content_filter', undefined])('rejects truncated/interrupted output (%s) without emitting a complete result', async reason => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([chunk('flowchart LR\nA -->'), { choices: [{ delta: {}, finish_reason: reason }] }])));
  const body = await output().text();expect(body).toContain('"type":"error"');expect(body).not.toContain('"type":"complete"');
});
it.each(['error','tool_calls','insufficient_system_resource'])('does not override explicit abnormal finish_reason %s with DONE',async reason=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(event(chunk('flowchart LR\nA-->B'))+event({choices:[{delta:{},finish_reason:reason}]})+'data: [DONE]\n\n')));
  const body=await output().text();expect(body).toContain('"type":"error"');expect(body).not.toContain('"type":"complete"');
});

it('redacts provider errors even when they reflect a credential and surfaces actionable status reasons', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('test-secret reflected provider body', { status: 500 })));
  const body = await output().text();expect(body).not.toContain('test-secret');expect(body).not.toContain('reflected');expect(body).toContain('"type":"error"');expect(body).toContain('暂时不可用');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('test-secret invalid key', { status: 401 })));
  const authBody = await output().text();expect(authBody).not.toContain('test-secret');expect(authBody).toContain('API 密钥无效或已过期');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('test-secret rate limit', { status: 429 })));
  const rateBody = await output().text();expect(rateBody).not.toContain('test-secret');expect(rateBody).toContain('请求过于频繁');
});

it('aborts the actual upstream stream when the client cancels', async () => {
  const cancel = vi.fn();let upstreamSignal: AbortSignal | undefined;
  vi.stubGlobal('fetch', vi.fn(async (_url, init) => { upstreamSignal = init.signal;return new Response(new ReadableStream({ cancel })); }));
  const reader = output().body!.getReader();await reader.read();
  await vi.waitFor(() => expect(upstreamSignal).toBeDefined());await reader.cancel();
  await vi.waitFor(() => expect(upstreamSignal?.aborted).toBe(true));await vi.waitFor(() => expect(cancel).toHaveBeenCalled());
});
