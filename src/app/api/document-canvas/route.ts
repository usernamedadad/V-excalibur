import { assertLocalRequest } from '@/lib/server/requestModelConfig';
import { readContextRequest } from '@/lib/server/contextReader';
import { readCanvasDocument } from '@/lib/server/documentCanvasReader';
import { requestErrorResponse } from '@/lib/server/request';
import { createRequestLifetime } from '@/lib/server/requestLifetime';
import { checkRateLimit, getRequestIp } from '@/lib/server/rateLimit';

export async function POST(request: Request) {
  const lifetime = createRequestLifetime(request.signal, 60_000, '文档解析超时，请按章节拆分后重试');
  try {
    assertLocalRequest(request);
    if (!checkRateLimit(`document-layout:${getRequestIp(request)}`, 30, 60 * 60 * 1000).allowed) {
      return Response.json({ success: false, message: '文档排版请求过于频繁，请稍后重试' }, { status: 429 });
    }
    const form = await readContextRequest(request);
    const file = form instanceof FormData && form.get('file');
    if (!(file instanceof File)) return Response.json({ success: false, message: '请选择文档文件' }, { status: 400 });
    const data = await readCanvasDocument(file, lifetime.signal);
    return Response.json({ success: true, data });
  } catch (error) {
    return requestErrorResponse(error) || Response.json({ success: false, message: error instanceof Error ? error.message : '文档排版失败' }, { status: lifetime.signal.aborted ? 499 : 400 });
  } finally { lifetime.dispose(); }
}
