import { z } from 'zod';
import { assertLocalRequest } from '@/lib/server/requestModelConfig';
import { readJsonBody, requestErrorResponse } from '@/lib/server/request';
import { feedbackFailure, FeedbackError, requireAdmin } from '@/lib/server/feedback/security';
import { listFeedback, updateFeedback } from '@/lib/server/feedback/store';

export const runtime = 'nodejs';
export async function GET(request: Request) {
  try { await requireAdmin(request); return Response.json({ items: await listFeedback() }, { headers: { 'Cache-Control': 'no-store' } }); }
  catch (error) { return feedbackFailure(error); }
}
export async function PATCH(request: Request) {
  try {
    assertLocalRequest(request); await requireAdmin(request);
    const parsed = z.object({ id: z.string().uuid(), state: z.enum(['pending', 'done']) }).strict().safeParse(await readJsonBody(request, 1024));
    if (!parsed.success) throw new FeedbackError('反馈状态格式不正确', 422);
    await updateFeedback(parsed.data.id, parsed.data.state);
    return Response.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return requestErrorResponse(error) || feedbackFailure(error); }
}
