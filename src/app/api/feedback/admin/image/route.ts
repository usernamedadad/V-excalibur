import { feedbackFailure, requireAdmin } from '@/lib/server/feedback/security';
import { feedbackImage } from '@/lib/server/feedback/store';

export const runtime = 'nodejs';
export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const bytes = await feedbackImage(new URL(request.url).searchParams.get('id') || '');
    return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" } });
  } catch (error) { return feedbackFailure(error); }
}
