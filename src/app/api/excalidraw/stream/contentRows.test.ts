import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/server/requestModelConfig', () => ({ assertLocalRequest: () => {}, resolveLlmConfig: () => ({
  apiKey: 'local-test-key', baseUrl: 'https://example.test/v1', modelId: 'fixture', maxTokens: 12000,
}) }));
vi.mock('@/lib/server/aiService', () => ({ callLLMStream: vi.fn() }));
vi.mock('@/lib/server/rateLimit', () => ({ checkRateLimit: () => ({ allowed: true }), getRequestIp: () => 'local' }));

import { POST } from './route';
import { callLLMStream } from '@/lib/server/aiService';
import { readSse } from '@/lib/excalidraw/native/sse';
import { NativeDesign } from '@/lib/excalidraw/native/design';

const source = {
  action: 'create', note: '设备数据经接入层进入处理与存储层。', title: '空气质量监测', elements: [
    { id: 'r2', type: 'rectangle', x: 0, y: 0, width: 600, height: 500, children: ['gateway', 'queue'] },
    { id: 'gateway', type: 'rectangle', x: 30, y: 70, width: 220, height: 120,
      cardContent: { title: '边缘网关', body: '校验与转发', layout: 'text' } },
    { id: 'queue', type: 'rectangle', x: 30, y: 260, width: 220, height: 120,
      cardContent: { title: '消息队列', body: '发布监测数据', layout: 'text' } },
    { id: 'report', type: 'arrow', connection: { start: { id: 'gateway', side: 'bottom' }, end: { id: 'queue', side: 'top' } } },
  ],
};
function upstream(value: unknown) {
  const frames = [...Array.from(JSON.stringify(value)).map(text => ({ choices: [{ delta: { content: text } }] })),
    { choices: [{ delta: {}, finish_reason: 'stop' }] }];
  return new Response(frames.map(frame => `data: ${JSON.stringify(frame)}\n\n`).join('') + 'data: [DONE]\n\n').body!;
}
async function generate(overrides: Record<string,unknown> = {}) {
  const response = await POST(new Request('http://localhost/api/excalidraw/stream', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      projectId: 'local', runId: 'rows-test', prompt: '画一个城市空气质量监测平台',
      mode: 'generate', baseRevision: '', availableLibraryItems: [], ...overrides,
    }),
  }));
  const events: Array<Record<string, any>> = [];
  for await (const frame of readSse(response.body!)) events.push(JSON.parse(frame));
  return events;
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('NATIVE_CONTENT_REVIEW', ''); vi.stubEnv('NATIVE_MATERIAL_REPAIR', '');
});
afterEach(() => vi.unstubAllEnvs());

it('streams authored cards inside a region without rows, finishes once and preserves the connector', async () => {
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(source));
  const events = await generate();
  expect(events.at(-1)?.type).toBe('complete');
  expect(events.some(event => event.type === 'generation-reset' || event.type === 'error')).toBe(false);
  expect(callLLMStream).toHaveBeenCalledTimes(1);
  const records = events.filter(event => event.type === 'record').map(event => event.record);
  const design = new NativeDesign();
  records.forEach(record => { design.accept(record); design.assertRenderable(); });
  expect(() => design.assertComplete()).not.toThrow();
  expect(design.changes.get('r2')?.contentRows).toBeUndefined();
  expect(design.changes.get('report')?.connection).toEqual(source.elements[3].connection);
  expect(records.findIndex(record => record.type === 'upsert')).toBeLessThan(records.findIndex(record => record.type === 'finish'));
});

it('repairs invalid explicit row references once and sanitizes them on the final attempt instead of aborting', async () => {
  const invalid = structuredClone(source);
  Object.assign(invalid.elements[0], { children: ['gateway', 'queue', 'report'], contentRows: [['gateway', 'report']] });
  vi.mocked(callLLMStream).mockImplementation(async () => upstream(invalid));
  const events = await generate();
  expect(callLLMStream).toHaveBeenCalledTimes(2);
  expect(events.some(event => event.type === 'generation-reset' && event.diagnostic?.reason?.includes('实际主体'))).toBe(true);
  expect(events.at(-1)?.type).toBe('complete');
  const records = events.filter(event => event.type === 'record').map(event => event.record);
  const resetRecords = records.slice(records.findLastIndex(r => r.type === 'action'));
  const design = new NativeDesign();
  resetRecords.forEach(record => design.accept(record));
  expect(() => design.assertComplete()).not.toThrow();
});

it.each([false,true])('publishes normalized final scene channels without losing arrows, literal scene=%s', async literal => {
  const value=structuredClone(source);
  Object.assign(value.elements[3],{connection:{start:{id:'gateway',side:'left'},end:{id:'queue',side:'left'},
    channels:[{axis:'x',side:'min',of:['scene'],gap:40}]}});
  if(literal) value.elements.push({id:'scene',type:'rectangle',x:650,y:0,width:120,height:120,children:[]});
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(value));
  const events=await generate();
  expect(events.at(-1)?.type).toBe('complete');
  expect(callLLMStream).toHaveBeenCalledTimes(1);
  const records=events.filter(e=>e.type==='record').map(e=>e.record);
  const design=new NativeDesign();records.forEach(record=>design.accept(record));
  expect(()=>design.assertComplete()).not.toThrow();
  expect(design.changes.get('report')?.connection?.channels?.[0].of).toEqual(literal?['scene']:'scene');
  expect(records.findIndex(r=>r.type==='upsert'&&r.elements.some((e:{id:string})=>e.id==='report')))
    .toBeLessThan(records.findIndex(r=>r.type==='finish'));
});

it.each([false,true])('validates completed edit references independently of record order, endpoint first=%s', async first => {
  const endpoint={id:'a',type:'rectangle',x:0,y:0,width:120,height:80,angle:0};
  const arrow={id:'new-arrow',type:'arrow',connection:{start:{id:'a',side:'right'},end:{id:'b',side:'left'}}};
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream({action:'edit',note:'连接已有节点',title:'连接',elements:first?[endpoint,arrow]:[arrow,endpoint]}));
  const events=await generate({mode:'edit',elements:[{...endpoint,angle:.25},{...endpoint,id:'b',x:300}]});
  expect(events.at(-1)?.type).toBe('complete');
  expect(events.some(e=>e.type==='generation-reset')).toBe(false);
  expect(callLLMStream).toHaveBeenCalledTimes(1);
});
