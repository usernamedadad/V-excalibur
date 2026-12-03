import { z } from "zod";
import { callLLMText, LLMServiceError } from "@/lib/server/aiService";
import { checkRateLimit, getRequestIp } from "@/lib/server/rateLimit";
import { readJsonBody, requestErrorResponse } from "@/lib/server/request";
import { resolveLlmConfig, assertLocalRequest } from "@/lib/server/requestModelConfig";
import { validateLlmBaseUrl } from "@/lib/server/validation";
import { customOutputTokenLimit } from "@/lib/server/outputTokenBudget";
import { modelProtocolShape } from "@/lib/shared/modelProtocol";
import { optionalOutputTokens } from '@/lib/shared/outputTokens';

const testConfigSchema = z.object({
  apiKey: z.string().trim().max(4096).optional(),
  baseUrl: z.string().trim().min(1).max(2048),
  modelId: z.string().trim().min(1).max(200),
  maxOutputTokens: optionalOutputTokens,
  ...modelProtocolShape,
  reasoningEffort: z.enum(["default", "none", "on"]).default("default"),
}).strict();

export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const rate = checkRateLimit(`ai:llm-config-test:${getRequestIp(request)}`, 30, 60 * 60 * 1000);
    if (!rate.allowed) {
      return Response.json({ success: false, message: "测试次数过多，请稍后再试" }, { status: 429 });
    }

    const parsed = testConfigSchema.safeParse(await readJsonBody(request, 8_000));
    if (!parsed.success) {
      return Response.json({ success: false, message: "请填写有效的 API 地址和模型名称" }, { status: 400 });
    }
    const baseUrl = validateLlmBaseUrl(parsed.data.baseUrl);
    if (!baseUrl) {
      return Response.json({ success: false, message: "API 地址无效或不允许访问" }, { status: 400 });
    }

    const saved = parsed.data.apiKey ? undefined : resolveLlmConfig(request);
    const config = {
      apiKey: parsed.data.apiKey || saved!.apiKey,
      baseUrl, modelId: parsed.data.modelId,
      apiStyle: parsed.data.apiStyle ?? saved?.apiStyle,
      thinking: parsed.data.thinking ?? saved?.thinking,
      maxTokens: customOutputTokenLimit(parsed.data.modelId, parsed.data.maxOutputTokens ?? saved?.maxOutputTokens),
    };
    const startedAt = Date.now();
    await callLLMText([
      { role: "system", content: "Reply with exactly: OK" },
      { role: "user", content: "Connection test. Reply with exactly: OK" },
    ], config, { maxTokens: parsed.data.reasoningEffort === 'on' ? 4096 : 1024,
      temperature: 0, timeout: 20_000, signal: request.signal, transportAttempts: 1,
      reasoningEffort: parsed.data.reasoningEffort, acceptEmptyOnLength: true });

    return Response.json({
      success: true,
      message: "接口连接成功；绘图能力需在画布中验证",
      data: { modelId: config.modelId, elapsedMs: Date.now() - startedAt },
    });
  } catch (error) {
    const knownResponse = requestErrorResponse(error);
    if (knownResponse) return knownResponse;
    return Response.json({ success: false, message: describeConnectionError(error) }, { status: 502 });
  }
}

function describeConnectionError(error: unknown): string {
  if (error instanceof LLMServiceError) {
    if (error.status === 401) return "API 密钥无效或已被服务商拒绝";
    if (error.status === 404) return "接口地址或模型名称不存在，请检查配置";
    if (error.status === 429) return "服务商暂时限流或可用额度不足";
    if (error.status && error.status >= 500) return `模型服务暂时不可用（HTTP ${error.status}）`;
    if (error.message.includes("超时")) return "模型服务响应超时，请检查服务状态后重试";
  }
  if (error instanceof Error && /fetch failed|network|连接/i.test(error.message)) {
    return "无法连接到模型服务，请检查 API 地址和网络";
  }
  return "模型连接测试失败，请检查 API 地址、密钥和模型名称";
}
