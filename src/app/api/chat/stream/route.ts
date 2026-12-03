import { z } from "zod";
import { callLLMStream } from "@/lib/server/aiService";
import { resolveLlmConfig, assertLocalRequest } from "@/lib/server/requestModelConfig";
import { checkRateLimit, getRequestIp } from "@/lib/server/rateLimit";
import { readJsonBody, requestErrorResponse } from "@/lib/server/request";
import { createChatResponseStream } from "@/lib/server/chatResponseStream";

const messageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string().max(40_000),
});
const bodySchema = z.object({ messages: z.array(messageSchema).min(1).max(100) });

export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const rate = checkRateLimit(`ai:stream:${getRequestIp(request)}`, 30, 60 * 60 * 1000);
    if (!rate.allowed) {
      return Response.json({ success: false, message: "AI 请求过于频繁，请稍后重试" }, { status: 429 });
    }

    const parsed = bodySchema.safeParse(await readJsonBody(request, 2_000_000));
    if (!parsed.success) {
      return Response.json({ success: false, message: "messages 格式不正确" }, { status: 400 });
    }

    const config = resolveLlmConfig(request);
    const stream = createChatResponseStream(
      (signal) => callLLMStream(parsed.data.messages, config, { signal }),
      request.signal,
    );

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    return requestErrorResponse(error) ||
      Response.json({ success: false, message: "AI 服务暂时不可用" }, { status: 500 });
  }
}
