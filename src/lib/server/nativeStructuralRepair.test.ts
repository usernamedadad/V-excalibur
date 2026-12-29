import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('./aiService', () => ({ callLLMStream: vi.fn() }));
vi.mock('./experience/modelPolicy', () => ({ recordExperienceUsage: vi.fn(),assertExperienceOriginalInput:vi.fn(),experienceOutputLimit:()=>undefined }));
import { callLLMStream } from './aiService';
import { streamNativeScene } from './nativeSceneGeneration';
import type { NativeEvent } from '@/lib/excalidraw/native/protocol';

const shape = (id: string) => ({ id, type: 'rectangle', x: 0, y: 0, width: 100, height: 70 });
const upstream = (value: unknown) => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(value) }, finish_reason: 'stop' }] })}\n\n`).body!;
const config = { apiKey: 'test', baseUrl: 'https://example.test/v1', modelId: 'test', maxTokens: 16000 };
beforeEach(() => { vi.mocked(callLLMStream).mockReset(); vi.stubEnv('NATIVE_CONTENT_REVIEW', '0'); });
it('preserves the complete model reasoning when a scene needs a structural correction with tools enabled',async()=>{
 const original={action:'create',note:'按接入和业务分层。',title:'架构',elements:[shape('a'),{...shape('region'),children:['typo']}]};
 const correction={action:'edit',note:'修正引用',title:'架构',elements:[{...shape('region'),children:['a']}]};
 const frame={choices:[{delta:{reasoning_content:'本轮完整的规划上下文。',content:JSON.stringify(original)},finish_reason:'stop'}]};
 vi.mocked(callLLMStream).mockResolvedValueOnce(new Response('data: '+JSON.stringify(frame)+'\n\n').body!)
  .mockResolvedValueOnce(upstream(correction));
 const events:NativeEvent[]=[];
 await streamNativeScene({prompt:'画微服务架构图',mode:'generate',reasoningEffort:'on',libraryCatalogue:true,elements:[],selectedIds:[]},config,
  [{libraryItemId:'settings',name:'Settings',width:50,height:50}],new AbortController().signal,{requestedAt:Date.now()},e=>events.push(e));
 const history=vi.mocked(callLLMStream).mock.calls[1][0];
 expect(vi.mocked(callLLMStream).mock.calls[1][2]?.tools).toBeUndefined();
 expect(history.find(m=>m.role==='assistant'&&m.content===JSON.stringify(original))?.reasoning_content).toBe('本轮完整的规划上下文。');
 expect(events.at(-1)?.type).toBe('complete');
});
it.each([false, true])('repairs an incomplete scene, including a combined valid/invalid chunk: %s', async combined => {
  const accepted = [shape('art'), { ...shape('service'), x: 200 }];
  const prefix = '{"action":"create","note":"图","title":"图","elements":[' + accepted.map(e => JSON.stringify(e)).join(',') + ',';
  const invalid = { ...shape('mq-bar'), label: { text: '消息队列' }, children: ['art'],
    contentLayout: 'icon-left', portLayout: 'row' };
  const contents = combined ? [prefix + JSON.stringify(invalid) + ']}'] : [prefix, JSON.stringify(invalid) + ']}'];
  const frames = contents.map((content, i) =>
    `data: ${JSON.stringify({ choices: [{ delta: { content }, ...(i === contents.length - 1 ? { finish_reason: 'stop' } : {}) }] })}\n\n`).join('');
  const fixed = { ...shape('mq-bar'), label: { text: '消息队列' }, children: ['art'], contentLayout: 'icon-left' };
  vi.mocked(callLLMStream).mockResolvedValueOnce(new Response(frames).body!)
    .mockResolvedValueOnce(upstream({ action: 'edit', note: '修正', title: '图', elements: [fixed] }));
  const events: NativeEvent[] = [];
  await streamNativeScene({ prompt: '画一个服务图，包含服务和消息队列', mode: 'generate', reasoningEffort: 'none', elements: [], selectedIds: [] },
    config, [], new AbortController().signal, { requestedAt: Date.now() }, event => events.push(event));
  const reset = events.findIndex(e => e.type === 'generation-reset');
  expect(reset).toBeGreaterThan(0);
  const final = events.slice(reset + 1).flatMap(e => e.type === 'record' && e.record.type === 'upsert' ? e.record.elements : []);
  expect(final.map(e => e.id)).toEqual(['art', 'service', 'mq-bar']);
  expect(final.find(e => e.id === 'service')).toEqual(accepted[1]);
  expect(events.at(-1)?.type).toBe('complete');
});
it('repairs a complete scene by a minimal patch, retaining all unmodified illustrations and suppressing a second introduction', async () => {
  const original = { action: 'create', note: '原始设计', title: '指南', elements: [shape('card'), shape('illustration'),
    { id: 'region', type: 'rectangle', x: 0, y: 0, width: 300, height: 150, children: ['card', 'misspelled'] }] };
  const correction = { action: 'edit', note: '已经修复', title: '指南', elements: [
    { ...original.elements[2], children: ['card', 'illustration'] }] };
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(original)).mockResolvedValueOnce(upstream(correction));
  const events: NativeEvent[] = [];
  await streamNativeScene({ prompt: '画一份指南', mode: 'generate', reasoningEffort: 'none', elements: [], selectedIds: [] },
    config, [], new AbortController().signal, { requestedAt: Date.now() }, event => events.push(event));
  const reset = events.findIndex(e => e.type === 'generation-reset');
  expect(reset).toBeGreaterThan(0);
  expect(events.slice(reset + 1).some(e => e.type === 'note-delta')).toBe(false);
  const ids = events.slice(reset + 1).flatMap(e => e.type === 'record' && e.record.type === 'upsert' ? e.record.elements.map(s => s.id) : []);
  expect(ids).toEqual(['card', 'illustration', 'region']);
  expect(events.at(-1)?.type).toBe('complete');
  expect(vi.mocked(callLLMStream).mock.calls[1][0].at(-1)?.content).toContain('只返回需要修正的元素');
});
it('streams local and cross-region relationships before EOF with their original endpoints', async () => {
  const layers = [0, 200, 400].map((y, i) => ({ ...shape(`layer${i}`), y, width: 900, height: 140 }));
  const nodes = [0, 200, 400].map((x, i) => ({ ...shape(`node${i}`), x: x + 30, y: 35 }));
  const edge = (id: string, end: string) => ({ id, type: 'arrow', x: 0, y: 0,
    connection: { start: { id: 'node0', side: 'right' }, end: { id: end, side: 'left' } } });
  const scene = JSON.stringify({ action: 'create', note: '说明', title: '概览', elements: [...layers, ...nodes, edge('local', 'node1'), edge('remote', 'node2')] });
  let upstreamController!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({ start(controller) { upstreamController = controller; } });
  vi.mocked(callLLMStream).mockResolvedValueOnce(stream);
  const encode = new TextEncoder(), events: NativeEvent[] = [];
  const generation = streamNativeScene({ prompt: '分层概览，相邻层连接', mode: 'generate', reasoningEffort: 'none', elements: [], selectedIds: [] },
    config, [], new AbortController().signal, { requestedAt: Date.now() }, event => events.push(event));
  const chunk = (content: string, finish = false) => encode.encode(`data: ${JSON.stringify({ choices: [{ delta: { content }, ...(finish ? { finish_reason: 'stop' } : {}) }] })}\n\n`);
  upstreamController.enqueue(chunk(scene.slice(0, -1)));
  const streamedIds = () => events.flatMap(event => event.type === 'record' && event.record.type === 'upsert' ? event.record.elements.map(e => e.id) : []);
  await vi.waitFor(() => expect(streamedIds()).toContain('node2'));
  expect(streamedIds()).toContain('local'); expect(streamedIds()).toContain('remote');
  expect(events.some(event=>event.type==='complete')).toBe(false);
  upstreamController.enqueue(chunk('}', true)); upstreamController.close(); await generation;
  expect(streamedIds()).toContain('local'); expect(streamedIds()).toContain('remote');
  const remote = events.flatMap(event => event.type === 'record' && event.record.type === 'upsert'
    ? event.record.elements : []).find(element => element.id === 'remote');
  expect(remote?.connection).toMatchObject({ start: { id: 'node0' }, end: { id: 'node2' } });
  expect(vi.mocked(callLLMStream)).toHaveBeenCalledTimes(1);
  expect(events.at(-1)?.type).toBe('complete');
});

it('publishes a structurally valid correction preview before the repair stream ends', async () => {
  const original = { action: 'create', note: '说明', title: '图', elements: [shape('art'), { ...shape('card'), children: ['missing'] }] };
  let pending!: ReadableStreamDefaultController<Uint8Array>;
  const correction = new ReadableStream<Uint8Array>({ start(c) { pending = c; } });
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(original)).mockResolvedValueOnce(correction);
  const events: NativeEvent[] = [];
  const run = streamNativeScene({ prompt: '画一个说明图', mode: 'generate', reasoningEffort: 'none', elements: [], selectedIds: [] },
    config, [], new AbortController().signal, { requestedAt: Date.now() }, e => events.push(e));
  await vi.waitFor(() => expect(events.some(e => e.type === 'generation-reset')).toBe(true));
  const text = JSON.stringify({ action: 'edit', note: '修正', title: '图', elements: [{ ...shape('card'), children: ['art'] }] });
  const chunk = (content: string, finish = false) => new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content }, ...(finish ? { finish_reason: 'stop' } : {}) }] })}\n\n`);
  pending.enqueue(chunk(text.slice(0, -1)));
  await vi.waitFor(() => expect(events.some(e => e.type === 'repair-preview')).toBe(true));
  expect(events.some(e => e.type === 'complete')).toBe(false);
  pending.enqueue(chunk('}', true)); pending.close(); await run;
  expect(events.at(-1)?.type).toBe('complete');
});

it.each(['画一个 RAG 流程图','画一个微服务架构图'])('streams connectors before EOF for %s without waiting for overview projection', async prompt => {
  let pending!: ReadableStreamDefaultController<Uint8Array>;
  vi.mocked(callLLMStream).mockResolvedValueOnce(new ReadableStream({ start(c) { pending = c; } }));
  const events: NativeEvent[] = [];
  const run = streamNativeScene({ prompt, mode: 'generate', reasoningEffort: 'none', elements: [], selectedIds: [] },
    config, [], new AbortController().signal, { requestedAt: Date.now() }, e => events.push(e));
  const scene = JSON.stringify({ action: 'create', note: '说明', title: '流程', elements: [shape('a'), { ...shape('b'), x: 200 },
    { id: 'edge', type: 'arrow', x: 0, y: 0, connection: { start: { id: 'a', side: 'right' }, end: { id: 'b', side: 'left' } } }] });
  const chunk = (content: string, finish = false) => new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content }, ...(finish ? { finish_reason: 'stop' } : {}) }] })}\n\n`);
  pending.enqueue(chunk(scene.slice(0, -1)));
  await vi.waitFor(() => expect(events.some(e => e.type === 'record' && e.record.type === 'upsert' && e.record.elements.some(s => s.id === 'edge'))).toBe(true));
  expect(events.some(e => e.type === 'complete')).toBe(false);
  pending.enqueue(chunk('}', true)); pending.close(); await run;
  expect(events.at(-1)?.type).toBe('complete');
});


it('recovers attempt-1 repair wrapped in prose with trailing commas, extra root keys, and omitted note/title', async () => {
  const original = { action: 'create', note: '初始图', title: '架构', elements: [shape('a'), shape('b'), { ...shape('region'), children: ['typo'] }] };
  const repairWithProse = '已为您修复了引用问题：\n```json\n{"summary":"fixed","removeIds":null,"elements":[{"id":"region","type":"rectangle","x":0,"y":0,"width":100,"height":70,"children":["a","b"],},],}\n```\n请查看。';
  vi.mocked(callLLMStream)
    .mockResolvedValueOnce(upstream(original))
    .mockResolvedValueOnce(new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: repairWithProse }, finish_reason: 'stop' }] })}\n\n`).body!);
  const events: NativeEvent[] = [];
  await streamNativeScene({ prompt: '画架构图', mode: 'generate', reasoningEffort: 'none', elements: [], selectedIds: [] },
    config, [], new AbortController().signal, { requestedAt: Date.now() }, e => events.push(e));
  expect(vi.mocked(callLLMStream)).toHaveBeenCalledTimes(2);
  expect(events.at(-1)?.type).toBe('complete');
  const reset = events.findIndex(e => e.type === 'generation-reset');
  const final = events.slice(reset + 1).flatMap(e => e.type === 'record' && e.record.type === 'upsert' ? e.record.elements : []);
  expect(final.map(e => e.id).sort()).toEqual(['a', 'b', 'region']);
});

it('salvages merged draft+correction when attempt-0 draft had dangling refs or unknown library IDs not fully patched on attempt 1', async () => {
  const original = {
    action: 'create', note: '草稿', title: '系统',
    elements: [
      shape('a'), { ...shape('b'), x: 200 }, { ...shape('c'), x: 400 },
      { id: 'region', type: 'rectangle', x: 0, y: 0, width: 600, height: 240, children: ['a', 'ghost'] },
    ],
  };
  const partialPatch = {
    action: 'edit', note: '更新节点', title: '系统',
    elements: [
      { ...shape('a'), label: { text: '入口' } },
      { id: 'bad-icon', type: 'library', libraryItemId: 'nonexistent-icon', name: 'Gateway', x: 0, y: 120, width: 80, height: 80 },
    ],
  };
  vi.mocked(callLLMStream)
    .mockResolvedValueOnce(upstream(original))
    .mockResolvedValueOnce(upstream(partialPatch));
  const events: NativeEvent[] = [];
  await streamNativeScene({ prompt: '画系统图', mode: 'generate', reasoningEffort: 'none', elements: [], selectedIds: [] },
    config, [], new AbortController().signal, { requestedAt: Date.now() }, e => events.push(e));
  expect(vi.mocked(callLLMStream)).toHaveBeenCalledTimes(2);
  expect(events.at(-1)?.type).toBe('complete');
  const reset = events.findIndex(e => e.type === 'generation-reset');
  const final = events.slice(reset + 1).flatMap(e => e.type === 'record' && e.record.type === 'upsert' ? e.record.elements : []);
  expect(final.find(e => e.id === 'bad-icon')?.type).toBe('rectangle');
  expect(final.find(e => e.id === 'region')?.children).toEqual(['a']);
});

it('salvages a substantial attempt-0 draft when attempt-1 returns completely unparseable output', async () => {
  const original = {
    action: 'create', note: '主体', title: '流程图',
    elements: [
      shape('step1'), { ...shape('step2'), x: 200 }, { ...shape('step3'), x: 400 },
      { id: 'broken-edge', type: 'arrow', x: 0, y: 0, connection: { start: { id: 'step1' }, end: { id: 'missing-step' } } },
    ],
  };
  vi.mocked(callLLMStream)
    .mockResolvedValueOnce(upstream(original))
    .mockResolvedValueOnce(new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: '抱歉我无法修复这个 JSON' }, finish_reason: 'stop' }] })}\n\n`).body!);
  const events: NativeEvent[] = [];
  await streamNativeScene({ prompt: '画三步流程图', mode: 'generate', reasoningEffort: 'none', elements: [], selectedIds: [] },
    config, [], new AbortController().signal, { requestedAt: Date.now() }, e => events.push(e));
  expect(vi.mocked(callLLMStream)).toHaveBeenCalledTimes(2);
  expect(events.at(-1)?.type).toBe('complete');
  const reset = events.findIndex(e => e.type === 'generation-reset');
  const final = events.slice(reset + 1).flatMap(e => e.type === 'record' && e.record.type === 'upsert' ? e.record.elements : []);
  expect(final.map(e => e.id).sort()).toEqual(['step1', 'step2', 'step3']);
});

it('normalizes extra arrow start/end binding fields and long polylines in tolerant streaming', async () => {
  const longPts = Array.from({ length: 60 }, (_, i) => [i * 4, (i % 3) * 5]);
  const scene = {
    action: 'create', note: '手绘连线', title: '时序',
    elements: [
      shape('a'), { ...shape('b'), x: 300 },
      { id: 'msg', type: 'arrow', x: 100, y: 35, points: [[0, 0], [200, 0]], start: { elementId: 'a', side: 'right', focus: 0 }, end: { id: 'b', gap: 2 } },
      { id: 'wave', type: 'line', x: 0, y: 120, points: longPts },
    ],
  };
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(scene));
  const events: NativeEvent[] = [];
  await streamNativeScene({ prompt: '画手绘时序图', mode: 'generate', reasoningEffort: 'none', elements: [], selectedIds: [] },
    config, [], new AbortController().signal, { requestedAt: Date.now() }, e => events.push(e));
  expect(vi.mocked(callLLMStream)).toHaveBeenCalledTimes(1);
  expect(events.at(-1)?.type).toBe('complete');
  const elements = events.flatMap(e => e.type === 'record' && e.record.type === 'upsert' ? e.record.elements : []);
  expect(elements.find(e => e.id === 'msg')).toMatchObject({ start: { id: 'a' }, end: { id: 'b' } });
  expect(elements.find(e => e.id === 'wave')?.points?.length).toBe(40);
});
