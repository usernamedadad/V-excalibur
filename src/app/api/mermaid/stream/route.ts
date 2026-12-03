import { mermaidRequestSchema } from '@/lib/server/mermaidRequest';
import { createMermaidResponseStream } from '@/lib/server/mermaidResponseStream';
import { assertLocalRequest, resolveLlmConfig } from '@/lib/server/requestModelConfig';
import { checkRateLimit, getRequestIp } from '@/lib/server/rateLimit';
import { isExperienceModelRequest } from '@/lib/server/experience/modelPolicy';
import { readJsonBody, requestErrorResponse } from '@/lib/server/request';

export const maxDuration = 1800;
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const rate = isExperienceModelRequest() ? {allowed:true} : checkRateLimit(`ai:generate:${getRequestIp(request)}`, 30, 3600_000);
    if (!rate.allowed) return Response.json({ message: 'AI 请求过于频繁，请稍后重试' }, { status: 429 });
    const parsed = mermaidRequestSchema.safeParse(await readJsonBody(request, 200_000));
    if (!parsed.success) return Response.json({ message: '生成参数不正确' }, { status: 400 });
    const stream = createMermaidResponseStream(parsed.data, resolveLlmConfig(request), request.signal);
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' } });
  } catch (error) {
    return requestErrorResponse(error) || Response.json({ message: '生成服务错误' }, { status: 500 });
  }
}
