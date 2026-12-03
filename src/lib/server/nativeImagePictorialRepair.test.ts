import { afterEach, expect, it, vi } from 'vitest';
import type { NativeRecord, NativeSkeleton } from '@/lib/excalidraw/native/protocol';
vi.mock('./nativeImagePictorialReview', async original => ({ ...await original<typeof import('./nativeImagePictorialReview')>(), reviewImageMotifs: vi.fn() }));
vi.mock('./nativeMaterialRedraw', () => ({ redrawNativeArtwork: vi.fn() }));
import { imageMotifCandidates, reviewImageMotifs } from './nativeImagePictorialReview';
import { redrawNativeArtwork } from './nativeMaterialRedraw';
import { applyImageMotifPatch, repairImagePictograms } from './nativeImagePictorialRepair';

const icon: NativeSkeleton = { id: 'icon', type: 'ellipse', x: 40, y: 80, width: 24, height: 24 };
const scene: NativeSkeleton[] = [{ id: 'region', type: 'rectangle', x: 0, y: 0, width: 900, height: 600, children: ['icon', 'caption'] }, icon,
  { id: 'caption', type: 'text', x: 80, y: 80, text: '工具', fontSize: 20 }];
const records: NativeRecord[] = [{ type: 'action', action: 'create' }, { type: 'upsert', elements: scene }, { type: 'finish', title: '示例' }];
const config = { apiKey: 'fixture', baseUrl: 'https://example.com', modelId: 'custom-vision', maxTokens: 12000 };
const patch: NativeSkeleton[] = [{ ...icon, type: 'rectangle', strokeColor: 'transparent', backgroundColor: 'transparent' },
  { id: 'icon__draw_0', type: 'rectangle', x: 42, y: 84, width: 20, height: 16 },
  { id: 'icon__draw_1', type: 'line', x: 52, y: 80, points: [[0, 0], [0, 4]] }];
const verdict = [{ candidateId: 'motif-0', subject: '机器人', features: ['天线', '眼睛'], evidence: '原图可见眼睛而当前只是圆圈', confidence: 'high' as const }];
afterEach(() => vi.resetAllMocks());

it('locates small illustration candidates, preserving text nodes, connectors and source objects', () => {
  const before = structuredClone(scene);
  expect(imageMotifCandidates(scene).map(c => c.partIds)).toEqual([['icon']]);
  expect(scene).toEqual(before);
  expect(imageMotifCandidates([...scene, { id: 'label', type: 'text', x: 42, y: 83, text: '开始' }])).toEqual([]);
  expect(imageMotifCandidates([...scene, { id: 'edge', type: 'arrow', x: 10, y: 10, width: 30, height: 70, end: { id: 'icon' } }])).toEqual([]);
});
it('keeps complete artwork groups together and updates explicit ownership to include every replacement part', () => {
  const parts: NativeSkeleton[] = [icon, { id: 'eye', type: 'ellipse' as const, x: 48, y: 87, width: 3, height: 3 }].map(e => ({ ...e, groupIds: ['art'] }));
  const input = [scene[0], ...parts, scene[2]], candidate = imageMotifCandidates(input)[0];
  expect(candidate.partIds).toEqual(['icon', 'eye']);
  const result = applyImageMotifPatch(input, candidate, patch);
  expect(result[0].children).toEqual(['icon', 'icon__draw_0', 'icon__draw_1', 'caption']);
  expect(result.some(e => e.id === 'eye')).toBe(false);
  expect(result.at(-1)).toEqual(scene[2]);
  expect(() => applyImageMotifPatch([...input, { ...icon, id: 'icon__draw_0' }], candidate, patch)).toThrow('冲突');
});
it('reviews an ungrouped notebook with its internal ruled lines as one drawing', () => {
  const page: NativeSkeleton = { ...icon, type: 'rectangle', width: 40, height: 60 };
  const lines: NativeSkeleton[] = [10, 20, 30].map(y => ({ id: `rule-${y}`, type: 'line', x: 45, y: 80 + y, points: [[0, 0], [30, 0]] }));
  const candidates = imageMotifCandidates([scene[0], page, ...lines, scene[2]]);
  expect(candidates).toHaveLength(1);
  expect(candidates[0].partIds).toEqual(['icon', 'rule-10', 'rule-20', 'rule-30']);
  expect(candidates[0].parts).toHaveLength(4);
});
it('does not split a rotated authored illustration group into a false empty-pot candidate', () => {
  const parts: NativeSkeleton[] = [{ ...icon, id: 'leaf', angle: .4, groupIds: ['plant'] },
    { ...icon, id: 'pot', type: 'rectangle', y: 110, groupIds: ['plant'] }];
  expect(imageMotifCandidates([scene[0], ...parts])).toEqual([]);
});
it('repairs an automatically selected motif while retaining unrelated layout, text and IDs', async () => {
  vi.mocked(reviewImageMotifs).mockResolvedValue(verdict);
  vi.mocked(redrawNativeArtwork).mockResolvedValue(patch);
  const result = await repairImagePictograms(records, 'data:image/png;base64,fixture', config, new AbortController().signal, Date.now() + 90000);
  const elements = result.flatMap(r => r.type === 'upsert' ? r.elements : []);
  expect(elements.find(e => e.id === 'caption')).toEqual(scene[2]);
  expect(elements.find(e => e.id === 'region')).toMatchObject({ x: 0, y: 0, width: 900, height: 600 });
  expect(elements.filter(e => e.id === 'icon')).toHaveLength(1);
  expect(result.at(-1)?.type).toBe('finish');
});
it.each(['default','none','on'] as const)('passes %s to both image review and local redraw',async effort=>{
  vi.mocked(reviewImageMotifs).mockResolvedValue(verdict);
  vi.mocked(redrawNativeArtwork).mockResolvedValue(patch);
  await repairImagePictograms(records,'image',config,new AbortController().signal,Date.now()+90000,undefined,effort);
  expect(vi.mocked(reviewImageMotifs).mock.calls[0][5]).toBe(effort);
  expect(vi.mocked(redrawNativeArtwork).mock.calls[0][6]).toBe(effort);
});
it('returns the complete baseline on review/redraw failures, skips unnecessary work and propagates cancellation', async () => {
  vi.mocked(reviewImageMotifs).mockRejectedValue(new Error('review unavailable'));
  expect(await repairImagePictograms(records, 'image', config, new AbortController().signal, Date.now() + 90000)).toBe(records);
  vi.mocked(reviewImageMotifs).mockResolvedValue(verdict); vi.mocked(redrawNativeArtwork).mockRejectedValue(new Error('unreadable drawing'));
  expect(await repairImagePictograms(records, 'image', config, new AbortController().signal, Date.now() + 90000)).toBe(records);
  vi.clearAllMocks();
  expect(await repairImagePictograms(records, 'image', config, new AbortController().signal, Date.now() + 1000)).toBe(records);
  expect(reviewImageMotifs).not.toHaveBeenCalled();
  const controller = new AbortController(); controller.abort();
  await expect(repairImagePictograms(records, 'image', config, controller.signal, Date.now() + 90000)).rejects.toThrow();
});
