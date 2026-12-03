import { beforeEach, expect, it, vi } from 'vitest';
const stream = vi.hoisted(() => vi.fn(() => new ReadableStream({ start(controller) { controller.close(); } })));
const rate=vi.hoisted(()=>vi.fn(()=>({allowed:true,retryAfter:0})));
vi.mock('@/lib/server/mermaidResponseStream', () => ({ createMermaidResponseStream: stream }));
vi.mock('@/lib/server/rateLimit', () => ({ checkRateLimit: rate, getRequestIp: () => 'test' }));
import { withExperienceModelPolicy } from '@/lib/server/experience/modelPolicy';
import { POST } from './route';
const config = { apiKey: 'offline-test', baseUrl: 'https://example.com/v1', modelId: 'test' };
const request = (body: unknown, origin = 'http://localhost:3000') => new Request('http://localhost:3000/api/mermaid/stream',
  { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-autoflow-model': encodeURIComponent(JSON.stringify(config)) }, body: JSON.stringify(body) });
beforeEach(() => {vi.clearAllMocks();rate.mockReturnValue({allowed:true,retryAfter:0});});
it('returns unbuffered SSE and passes the existing source and model through', async () => {
  const response = await POST(request({ prompt: '修改图表', currentCode: 'flowchart LR\nA-->B' }));
  expect(response.status).toBe(200);expect(response.headers.get('content-type')).toBe('text/event-stream');
  expect(response.headers.get('x-accel-buffering')).toBe('no');expect(stream).toHaveBeenCalledOnce();
  expect(stream.mock.calls[0]).toEqual([expect.objectContaining({ currentCode: 'flowchart LR\nA-->B' }), expect.objectContaining(config), expect.any(AbortSignal)]);
});
it.each([{}, { prompt: '' }, { prompt: 'x', direction: 'bad' }])('rejects invalid requests before opening a model stream: %j', async body => {
  expect((await POST(request(body))).status).toBe(400);expect(stream).not.toHaveBeenCalled();
});
it('retains same-origin checks', async () => {
  expect((await POST(request({ prompt: 'x' }, 'https://other.example'))).status).not.toBe(200);expect(stream).not.toHaveBeenCalled();
});
it('uses the trusted Redis-metered context without pooling anonymous users into a local IP cap',async()=>{
  rate.mockReturnValue({allowed:false,retryAfter:60});
  const direct=request({prompt:'画流程图'});direct.headers.set('x-autoflow-experience','true');
  expect((await POST(direct)).status).toBe(429);
  rate.mockClear();
  const metered=await withExperienceModelPolicy(()=>POST(request({prompt:'画流程图'})));
  expect(metered.status).toBe(200);
  expect(rate).not.toHaveBeenCalled();
});
