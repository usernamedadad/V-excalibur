import { expect, it, vi } from 'vitest';
vi.mock('./aiService', () => ({ callLLMStream: vi.fn() }));
vi.mock('./experience/modelPolicy', () => ({ recordExperienceUsage: vi.fn(), experienceOutputLimit: () => undefined }));
import { callLLMStream } from './aiService';
import { reviewNativeScene } from './nativeSceneReview';
import { NativeDesign } from '@/lib/excalidraw/native/design';
const config = { apiKey: 'test', baseUrl: 'https://example.test/v1', modelId: 'custom', maxTokens: 16000 };
function upstream(value: unknown) {
  return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(value) }, finish_reason: 'stop' }] })}\n\n`).body!;
}
function run(value: unknown) {
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(value));
  return reviewNativeScene('不要使用任何图库图标', 'generate', new NativeDesign(), [], config, 'none', new AbortController().signal);
}
it('accepts a requirement-based finding without using a material keyword map', async () => {
  const result = await run({ ok: false, issues: [{ requirement: '不要使用任何图库图标', problem: '仍引用了图库图标' }] });
  expect(result.ok).toBe(false);
});
it('rejects invented requirements and contradictory review verdicts', async () => {
  await expect(run({ ok: false, issues: [{ requirement: '必须使用蓝色', problem: '不是蓝色' }] })).rejects.toThrow('有效依据');
  await expect(run({ ok: true, issues: [{ requirement: '图库图标', problem: '还有图标' }] })).rejects.toThrow('有效依据');
});
