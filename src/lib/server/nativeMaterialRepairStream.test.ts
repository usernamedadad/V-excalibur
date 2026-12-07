import { afterEach, expect, it, vi } from 'vitest';
vi.mock('./aiService', () => ({ callLLMStream: vi.fn() }));
vi.mock('./experience/modelPolicy', () => ({ recordExperienceUsage: vi.fn(),assertExperienceOriginalInput:vi.fn(),experienceOutputLimit:()=>undefined }));
vi.mock('./nativeMaterialRepair', () => ({ repairNativeMaterials: vi.fn() }));
import { callLLMStream } from './aiService';
import { repairNativeMaterials } from './nativeMaterialRepair';
import { streamNativeScene } from './nativeSceneGeneration';
import type { NativeSkeleton, NativeEvent } from '@/lib/excalidraw/native/protocol';
afterEach(() => vi.unstubAllEnvs());
it('publishes the local primitive replacement with its original endpoint and keeps the scene complete', async () => {
  vi.stubEnv('NATIVE_MATERIAL_REPAIR', '1'); vi.stubEnv('NATIVE_CONTENT_REVIEW', '0'); vi.stubEnv('NATIVE_ORGANIZATION_BRIEF', '0');
  const elements: NativeSkeleton[] = [
    { id: 'card', type: 'rectangle', x: 0, y: 0, width: 200, height: 100, children: ['icon'] },
    { id: 'icon', type: 'library', libraryItemId: 'fixture', x: 10, y: 10, width: 60, height: 60 },
  ];
  const patch: NativeSkeleton[] = [{ id: 'icon', type: 'rectangle', x: 10, y: 10, width: 60, height: 60, strokeColor: 'transparent' },
    { id: 'icon__draw_0', type: 'ellipse', x: 20, y: 20, width: 40, height: 40 }];
  vi.mocked(repairNativeMaterials).mockResolvedValue({ elements: [elements[0], ...patch], patches: patch });
  const content = JSON.stringify({ action: 'create', note: '说明', title: '图', elements });
  vi.mocked(callLLMStream).mockResolvedValue(new Response(`data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\n`).body!);
  const events: NativeEvent[] = [];
  await streamNativeScene({ prompt: '画一个图', mode: 'generate', reasoningEffort: 'none', elements: [], selectedIds: [] },
    { apiKey: 'test', baseUrl: 'https://example.test/v1', modelId: 'test', maxTokens: 4000 },
    [{ libraryItemId: 'fixture', name: 'Fixture', width: 60, height: 60 }], new AbortController().signal,
    { requestedAt: Date.now() }, e => events.push(e));
  const updates = events.flatMap(e => e.type === 'record' && e.record.type === 'upsert' ? e.record.elements : []);
  expect(updates.findLast(e => e.id === 'icon')?.type).toBe('rectangle');
  expect(updates.filter(e => e.id === 'card')).toEqual([elements[0]]);
  expect(events.at(-1)?.type).toBe('complete');
});
