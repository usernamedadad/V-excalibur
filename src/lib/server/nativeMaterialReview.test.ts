import { expect, it, vi } from 'vitest';
vi.mock('./aiService', () => ({ callLLMText: vi.fn() }));
import { materialReviewSubjects, reviewNativeMaterials } from './nativeMaterialReview';
import { callLLMText } from './aiService';

it('uses explicit ownership and ignores nearby unrelated captions and broad empty regions', () => {
  const subjects = materialReviewSubjects([
    { id: 'icon', type: 'library', libraryItemId: 'cloud', x: 0, y: 0, width: 50, height: 50 },
    { id: 'card', type: 'rectangle', x: 0, y: 0, width: 150, height: 80, label: { text: 'API 网关' }, children: ['icon'] },
    { id: 'near', type: 'text', x: 0, y: 0, text: '云服务' },
  ], [{ libraryItemId: 'cloud', name: 'Cloud', width: 50, height: 50 }]);
  expect(subjects).toHaveLength(1);
  expect(subjects[0].subjectLabels).toEqual(['API 网关']);
});
it('rejects invented verdict targets rather than applying advice to another subject', async () => {
  vi.mocked(callLLMText).mockResolvedValue({ content: JSON.stringify({ choices: [
    { instanceId: 'invented', verdict: 'mismatch', reason: '错误', drawing: '图案' },
  ] }) } as Awaited<ReturnType<typeof callLLMText>>);
  await expect(reviewNativeMaterials([{ instanceId: 'real', subjectLabels: ['组件'], material: { name: '图案', aliases: [], appearance: '' } }],
    { apiKey: 'test', baseUrl: 'https://example.test/v1', modelId: 'test', maxTokens: 2500 }, new AbortController().signal)).rejects.toThrow('未知主体');
});
it('passes direct scope headings without collecting unrelated peer-card labels', () => {
  const result = materialReviewSubjects([
    { id: 'scope', type: 'rectangle', x: 0, y: 0, width: 800, height: 200, children: ['heading', 'card', 'peer'] },
    { id: 'heading', type: 'text', x: 0, y: 0, text: '数据存储层' },
    { id: 'card', type: 'rectangle', x: 20, y: 40, width: 150, height: 100, children: ['icon'], label: { text: '订单库' } },
    { id: 'peer', type: 'rectangle', x: 220, y: 40, width: 150, height: 100, label: { text: '其他库' } },
    { id: 'icon', type: 'library', libraryItemId: 'asset', x: 30, y: 50, width: 50, height: 50 },
  ], [{ libraryItemId: 'asset', name: 'Server', width: 50, height: 50 }]);
  expect(result[0].scopeLabels).toEqual(['数据存储层']);
  expect(result[0].subjectLabels).toEqual(['订单库']);
});
