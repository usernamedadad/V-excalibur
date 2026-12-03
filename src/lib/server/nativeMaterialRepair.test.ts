import { expect, it, vi } from 'vitest';
vi.mock('./nativeMaterialReview', () => ({ materialReviewSubjects: vi.fn(() => [{ instanceId: 'icon', subjectLabels: ['主体'] }]), reviewNativeMaterials: vi.fn() }));
vi.mock('./nativeMaterialRedraw', () => ({ redrawNativeMaterial: vi.fn() }));
import { reviewNativeMaterials } from './nativeMaterialReview';
import { redrawNativeMaterial } from './nativeMaterialRedraw';
import { repairNativeMaterials } from './nativeMaterialRepair';
import type { NativeSkeleton } from '@/lib/excalidraw/native/protocol';
const original: NativeSkeleton[] = [{ id: 'icon', type: 'library', libraryItemId: 'wrong', x: 0, y: 0, width: 80, height: 80 },
  { id: 'card', type: 'rectangle', x: 0, y: 0, width: 200, height: 100, label: { text: '主体' } }];
const config = { apiKey: 'test', baseUrl: 'https://example.test/v1', modelId: 'test', maxTokens: 4000 };
it('changes only a rejected instance and preserves every other source object', async () => {
  vi.mocked(reviewNativeMaterials).mockResolvedValue([{ instanceId: 'icon', verdict: 'mismatch', reason: '指代错误', drawing: '识别部件' }]);
  vi.mocked(redrawNativeMaterial).mockResolvedValue([{ id: 'icon', type: 'rectangle', x: 0, y: 0, width: 80, height: 80 }]);
  const result = await repairNativeMaterials(original, [], config, new AbortController().signal, 'on');
  expect(result.patches).toHaveLength(1); expect(result.elements[1]).toBe(original[1]);
  expect(vi.mocked(reviewNativeMaterials).mock.calls.at(-1)?.[3]).toBe('on');
});
it('keeps a drawable scene on invalid advice but propagates cancellation', async () => {
  vi.mocked(reviewNativeMaterials).mockRejectedValue(new Error('invalid JSON'));
  expect((await repairNativeMaterials(original, [], config, new AbortController().signal)).elements).toEqual(original);
  const controller = new AbortController(); controller.abort();
  await expect(repairNativeMaterials(original, [], config, controller.signal)).rejects.toThrow();
});
it('preserves a complete primary draft when optional review hits a provider quota error', async () => {
  vi.mocked(redrawNativeMaterial).mockClear();
  vi.mocked(reviewNativeMaterials).mockRejectedValue(Object.assign(new Error('quota denied'), { status: 429 }));
  const result = await repairNativeMaterials(original, [], config, new AbortController().signal);
  expect(result.elements).toEqual(original); expect(result.patches).toEqual([]);
  expect(redrawNativeMaterial).not.toHaveBeenCalled();
});
