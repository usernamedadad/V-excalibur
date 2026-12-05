import { z } from 'zod';
import { assertLocalRequest } from '@/lib/server/requestModelConfig';
import { readBoundedBody } from '@/lib/server/boundedBody';
import { requestErrorResponse } from '@/lib/server/request';
import { feedbackEnabled, feedbackFailure, FeedbackError, limitFeedback } from '@/lib/server/feedback/security';
import { saveFeedback } from '@/lib/server/feedback/store';

export const runtime = 'nodejs';
const fields = z.object({ content: z.string().trim().min(1).max(5000), contact: z.string().trim().max(200),
  page: z.string().max(180).regex(/^\/[a-zA-Z0-9/_-]*$/) });
export async function GET() {
  return Response.json({ enabled: feedbackEnabled() }, { headers: { 'Cache-Control': 'no-store' } });
}
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    await limitFeedback(request, 'submit');
    const bytes = await readBoundedBody(request.body, 4 * 1024 * 1024 + 32000, request.signal);
    let form: FormData;
    try { form = await new Response(bytes, { headers: { 'content-type': request.headers.get('content-type') || '' } }).formData(); }
    catch { throw new FeedbackError('反馈格式不正确', 400); }
    const parsed = fields.safeParse({ content: form.get('content'), contact: form.get('contact') || '', page: form.get('page') || '/' });
    if (!parsed.success) throw new FeedbackError('请填写反馈内容（不超过 5000 字），联系方式不超过 200 字', 422);
    const file = form.get('screenshot');
    if (file && !(file instanceof File)) throw new FeedbackError('截图格式不正确', 422);
    await saveFeedback({ ...parsed.data, browser: (request.headers.get('user-agent') || '').slice(0, 400),
      release: (process.env.APP_RELEASE || 'unknown').slice(0, 80) }, file instanceof File && file.size ? file : undefined);
    return Response.json({ success: true }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return requestErrorResponse(error) || feedbackFailure(error); }
}
