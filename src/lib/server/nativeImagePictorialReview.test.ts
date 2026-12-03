import { afterEach, expect, it, vi } from 'vitest';
vi.mock('./aiService', () => ({ callLLMText: vi.fn() }));
import { callLLMText } from './aiService';
import { imageMotifCandidates, reviewImageMotifs } from './nativeImagePictorialReview';
const candidates = imageMotifCandidates([{ id: 'page', type: 'rectangle', x: 0, y: 0, width: 900, height: 600 },
  { id: 'circle', type: 'ellipse', x: 40, y: 40, width: 24, height: 24 }]);
const config = { apiKey: 'fixture', baseUrl: 'https://example.com', modelId: 'custom-vision', maxTokens: 6000 };
afterEach(() => vi.resetAllMocks());
it('keeps legitimate source geometry and uncertain observations instead of inventing pictograms', async () => {
  vi.mocked(callLLMText).mockResolvedValue({ finishReason: 'stop', content: JSON.stringify({ repairs: [] }) });
  expect(await reviewImageMotifs('source-image', candidates, config, new AbortController().signal)).toEqual([]);
  vi.mocked(callLLMText).mockResolvedValue({ finishReason: 'stop', content: JSON.stringify({ repairs: [{ candidateId: 'motif-0', subject: '不明图形',
    features: ['无法确定'], evidence: '原图不清楚', confidence: 'uncertain' }] }) });
  expect(await reviewImageMotifs('source-image', candidates, config, new AbortController().signal)).toEqual([]);
});
it('rejects unknown candidate IDs and incomplete reviews without applying patches', async () => {
  vi.mocked(callLLMText).mockResolvedValue({ finishReason: 'stop', content: JSON.stringify({ repairs: [{ candidateId: 'invented', subject: '机器人',
    features: ['眼睛'], evidence: '原图可见', confidence: 'high' }] }) });
  await expect(reviewImageMotifs('source', candidates, config, new AbortController().signal)).rejects.toThrow('未知');
  vi.mocked(callLLMText).mockResolvedValue({ content: '{', finishReason: 'length' });
  await expect(reviewImageMotifs('source', candidates, config, new AbortController().signal)).rejects.toThrow('完整');
});
