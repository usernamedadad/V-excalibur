import { assertLocalRequest } from "@/lib/server/requestModelConfig";
import { z } from "zod";
import { checkRateLimit, getRequestIp } from "@/lib/server/rateLimit";
import { requestErrorResponse } from "@/lib/server/request";
import { ContextFetchError, ContextInputError, readContextRequest, readReferenceFile, readReferenceUrl } from "@/lib/server/contextReader";

const urlSchema = z.object({ url: z.string().trim().url().max(2_000) });

function getFileLabel(file: File): string {
  return file.name.trim().slice(0, 160) || '参考资料';
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const rate = checkRateLimit(`context:${getRequestIp(request)}`, 30, 60 * 60 * 1000);
    if (!rate.allowed) return Response.json({ success: false, message: '参考资料读取过于频繁，请稍后重试' }, { status: 429 });

    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await readContextRequest(request) as FormData;
      const file = formData.get('file');
      if (!(file instanceof File)) return Response.json({ success: false, message: '未上传参考文件' }, { status: 400 });
      const content = await readReferenceFile(file, request.signal);
      if (!content) return Response.json({ success: false, message: '文件中没有读取到可用文本' }, { status: 400 });
      return Response.json({ success: true, data: { type: 'file', name: getFileLabel(file), content } });
    }

    const parsed = urlSchema.safeParse(await readContextRequest(request));
    if (!parsed.success) return Response.json({ success: false, message: '链接地址不正确' }, { status: 400 });
    const source = await readReferenceUrl(parsed.data.url, request.signal);
    return Response.json({ success: true, data: { type: 'link', ...source } });
  } catch (error) {
    const message = error instanceof Error ? error.message : '读取参考资料失败';
    if (error instanceof Error && error.name === 'AbortError') return Response.json({ success: false, message: '参考资料读取已取消' }, { status: 499 });
    if (error instanceof Error && error.name === 'TimeoutError') return Response.json({ success: false, message }, { status: 504 });
    if (error instanceof ContextInputError) return Response.json({ success: false, message }, { status: 400 });
    if (error instanceof ContextFetchError) return Response.json({ success: false, message }, { status: 502 });
    return requestErrorResponse(error) || Response.json({ success: false, message: '读取参考资料失败，请稍后重试' }, { status: 500 });
  }
}
