import { z } from "zod";
import { generateMermaid } from "@/lib/server/aiService";
import { resolveLlmConfig, assertLocalRequest } from "@/lib/server/requestModelConfig";
import { checkRateLimit, getRequestIp } from "@/lib/server/rateLimit";
import { readJsonBody, requestErrorResponse } from "@/lib/server/request";

const bodySchema = z.object({
  prompt: z.string().trim().min(1).max(50_000),
  direction: z.enum(["TD", "LR", "BT", "RL"]).optional(),
  detailLevel: z.enum(["overview", "standard", "detailed"]).optional(),
  currentCode: z.string().max(100_000).optional(),
  currentTitle: z.string().trim().max(120).optional(),
  reasoningEffort: z.enum(['default', 'none', 'on']).default('default'),
});

export const maxDuration = 1800;

export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const rate = checkRateLimit(`ai:generate:${getRequestIp(request)}`, 30, 60 * 60 * 1000);
    if (!rate.allowed) {
      return Response.json({ success: false, message: "AI 请求过于频繁，请稍后重试" }, { status: 429 });
    }

    const parsed = bodySchema.safeParse(await readJsonBody(request, 200_000));
    if (!parsed.success) {
      return Response.json({ success: false, message: "生成参数不正确" }, { status: 400 });
    }

    const result = await generateMermaid(
      parsed.data.prompt,
      parsed.data.direction || "auto",
      resolveLlmConfig(request),
      request.signal,
      { detailLevel: parsed.data.detailLevel, currentTitle: parsed.data.currentTitle, currentCode: parsed.data.currentCode,
        reasoningEffort: parsed.data.reasoningEffort },
    );
    if (result.success) return Response.json({ success: true, data: result.data, message: "生成成功" });
    return Response.json({ success: false, message: result.message || "生成失败" }, { status: 502 });
  } catch (error) {
    return requestErrorResponse(error) ||
      Response.json({ success: false, message: "生成服务错误" }, { status: 500 });
  }
}
