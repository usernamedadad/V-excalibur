import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('./aiService', () => ({ callLLMStream: vi.fn() }));
vi.mock('./experience/modelPolicy', () => ({ recordExperienceUsage: vi.fn(),assertExperienceOriginalInput:vi.fn(),experienceOutputLimit:()=>undefined }));
import { callLLMStream } from './aiService';
import { streamNativeScene } from './nativeSceneGeneration';
import { NativeDesign } from '@/lib/excalidraw/native/design';
import type { NativeEvent, NativeRecord } from '@/lib/excalidraw/native/protocol';
import { pictorialTextIssues } from './nativePictorialText';
import fixture from './__fixtures__/native-file-emoji.json';

const config = { apiKey: 'fixture', baseUrl: 'https://example.test/v1', modelId: 'fixture', maxTokens: 16000 };
function upstream(text: string) {
  return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: 'stop' }] })}\n\n`).body!;
}
beforeEach(() => {
  vi.mocked(callLLMStream).mockReset();
  vi.stubEnv('NATIVE_CONTENT_REVIEW', '0'); vi.stubEnv('NATIVE_MATERIAL_REPAIR', '0');
});
afterEach(() => vi.unstubAllEnvs());
async function generate() {
  const events: NativeEvent[] = [];
  await streamNativeScene({ prompt: fixture.request, mode: 'generate', reasoningEffort: 'none', elements: [], selectedIds: [] },
    config, [], new AbortController().signal, { requestedAt: Date.now() }, event => events.push(event));
  const records = events.flatMap(event => event.type === 'record' ? [event.record] : []);
  let result = new NativeDesign();
  for (const record of records) {
    if (record.type === 'action' && record.action !== 'edit') result = new NativeDesign();
    result.accept(record);
  }
  result.assertComplete();
  return { events, records, result };
}

it('finishes an otherwise valid scene locally without requesting an emoji correction', async () => {
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(JSON.stringify({ action: 'create', title: '文件上传', note: '原生组件',
    elements: [{ id: 'icon', type: 'text', x: 20, y: 20, width: 32, height: 32, text: '📄', fontSize: 20 },
      { id: 'name', type: 'text', x: 60, y: 20, text: 'report.pdf', fontSize: 16 }] })));
  const { events, result } = await generate();
  expect(events.at(-1)?.type).toBe('complete');
  expect(events.some(event => event.type === 'generation-reset')).toBe(false);
  expect(vi.mocked(callLLMStream)).toHaveBeenCalledTimes(1);
  expect(result.changes.get('icon')?.type).toBe('rectangle');
  expect(result.changes.get('name')?.text).toBe('report.pdf');
});

it('replays the captured failed Nemotron response and preserves its complete repaired draft', async () => {
  fixture.attempts.forEach(text => vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(text)));
  const { events, records, result } = await generate();
  expect(events.at(-1)?.type).toBe('complete');
  expect(vi.mocked(callLLMStream)).toHaveBeenCalledTimes(fixture.attempts.length);
  expect(events.filter(event => event.type === 'generation-reset').every(event => event.reason === 'format')).toBe(true);
  const scene = [...result.changes.values()];
  expect(pictorialTextIssues(scene, [], fixture.request)).toEqual([]);
  for (const state of ['pending', 'uploading', 'failed']) {
    for (const file of [1, 2, 3]) expect(result.changes.get(`${state}-file${file}-icon-text`)?.type).toBe('rectangle');
  }
  expect(scene.some(element => element.text === 'document.pdf')).toBe(true);
  expect(records.filter((record): record is Extract<NativeRecord, { type: 'upsert' }> => record.type === 'upsert')
    .flatMap(record => record.elements).every(element => pictorialTextIssues([element], [], fixture.request).length === 0)).toBe(true);
});
