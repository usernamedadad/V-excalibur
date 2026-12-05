import { z } from 'zod';
import { assertLocalRequest } from '@/lib/server/requestModelConfig';
import { readJsonBody, requestErrorResponse } from '@/lib/server/request';
import { closeAdminSession, createAdminSession, feedbackFailure, FeedbackError, limitFeedback,
  requireAdmin, sessionCookie, verifyPassword } from '@/lib/server/feedback/security';

export const runtime = 'nodejs';
export async function GET(request: Request) {
  try { await requireAdmin(request); return Response.json({ authenticated: true }, { headers: { 'Cache-Control': 'no-store' } }); }
  catch (error) { return feedbackFailure(error); }
}
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    await limitFeedback(request, 'login');
    const parsed = z.object({ password: z.string().min(1).max(200) }).strict().safeParse(await readJsonBody(request, 2048));
    if (!parsed.success || !await verifyPassword(parsed.data.password)) throw new FeedbackError('密码不正确', 401);
    const token = await createAdminSession();
    return Response.json({ authenticated: true }, { headers: { 'Set-Cookie': sessionCookie(token), 'Cache-Control': 'no-store' } });
  } catch (error) { return requestErrorResponse(error) || feedbackFailure(error); }
}
export async function DELETE(request: Request) {
  try {
    assertLocalRequest(request); await closeAdminSession(request);
    return Response.json({ success: true }, { headers: { 'Set-Cookie': sessionCookie('', true), 'Cache-Control': 'no-store' } });
  } catch (error) { return requestErrorResponse(error) || feedbackFailure(error); }
}
