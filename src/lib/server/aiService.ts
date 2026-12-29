import type { LLMRuntimeConfig } from "@/lib/server/requestModelConfig";
import { mermaidMessages, mermaidResult } from './mermaidRequest';
import { IMAGE_RECOGNITION_PROMPT } from "@/lib/server/prompts/imageRecognition";
import { getIncrementalEditPrompt } from "@/lib/server/prompts/incrementalEdit";
import { extractMermaidCode } from "@/lib/mermaidUtils";
import type { DiagramDetailLevel } from "@/lib/diagram/ir/types";
import type { DiagramDocument } from "@/lib/diagram/ir/types";
import { parseDiagramDiff, type DiagramSemanticDiff } from "@/lib/diagram/ir/diff";
import { getDiagramEditPrompt } from "@/lib/server/prompts/diagramEdit";
import { createRequestLifetime, protectResponseStream, waitForRetry } from "./requestLifetime";
import { outputTokenBudget } from "./outputTokenBudget";
import { outputLimitSender } from './outputLimitFallback';
import { observeExperienceUsageStream } from './experience/usageStream';
import { experienceUsageRecorder, enforceExperienceInput, isExperienceModelRequest, reserveExperienceAttempt, experienceFreeModelId, experienceOutputLimit } from './experience/modelPolicy';
import { ExperienceError } from './experience/ledger';
import { reasoningOptions } from './reasoningOptions';
import { nativeGenerationTimeoutMs, type ReasoningEffort } from '../shared/reasoning';
import { observeNativeGeneration } from './nativeGenerationObservation';
import { modelApiStyle, type ParameterMap } from '../shared/modelProtocol';
import { sendWithThinkingCompatibility, ThinkingCompatibilityError } from './thinkingCompatibility';
import { modelFetch } from './modelFetch';
import {anthropicToolDefinitions,anthropicToolMessage,anthropicResponseTools,parseModelToolCalls,type ModelTool,type ToolMessage} from './modelTools';
import {normalizeAnthropicStream} from './anthropicStream';
import {normalizeOpenRouterStream} from './openRouterStream';
import { retryModelConnection } from './retryModelConnection';

const MAX_RETRIES = 3;
const RETRY_DELAY = 1000;

export type LLMMessage = ToolMessage;

function messageTextSize(messages: LLMMessage[]): number {
  return messages.reduce((total, message) => total + (message.reasoning_content?.length||0) + (typeof message.content === "string"
    ? message.content.length : message.content.reduce<number>((size, part) => {
      const text = (part as { text?: unknown } | null)?.text;
      return size + (typeof text === "string" ? text.length : 0);
    }, 0)), 0);
}
export type LLMResponseFormat =
  | { type: "json_object" }
  | { type: "json_schema"; json_schema: { name: string; strict?: boolean; schema: Record<string, unknown> } };
type LLMPayload = {
  model?: string;
  messages: LLMMessage[];
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
  response_format?: LLMResponseFormat;
  providerParameters?: ParameterMap;
  stream_options?: { include_usage: true };
  tools?:ModelTool[];
};

export type LLMResponse = {
  success: boolean;
  data?: unknown;
  message?: string;
  status?: number;
};

export type LLMTextResult = { content: string; finishReason: string | null;toolCalls?:ReturnType<typeof parseModelToolCalls>;assistantMessage?:LLMMessage };

export class LLMServiceError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "LLMServiceError";
  }
}

async function callLLM(
  payload: LLMPayload,
  config: LLMRuntimeConfig,
  options: { timeout?: number; signal?: AbortSignal; transportAttempts?: number; reasoningEffort?: ReasoningEffort; useProviderOutputLimit?: boolean } = {},
): Promise<LLMResponse> {
  const model = config.modelId;
  const experience = enforceExperienceInput(payload.messages);
  payload = { ...payload, max_tokens: outputTokenBudget({ modelId: model,
    ceiling: experience ? Math.min(config.maxTokens,experienceOutputLimit() ?? 16000) : config.maxTokens, inputChars: messageTextSize(payload.messages), requested: payload.max_tokens }) };
  const anthropic = modelApiStyle(config) === 'anthropic';
  // BYOK thinking uses the endpoint's output limit, not our prompt-size estimate.
  // Anthropic requires max_tokens; hosted experience still has its own allowance.
  if (options.useProviderOutputLimit && (experienceFreeModelId() || !experience
    && options.reasoningEffort !== 'none')) payload.max_tokens = config.maxTokens;
  const timeout = options.timeout || 60_000;
  const attempts = options.transportAttempts ?? MAX_RETRIES;
  const outputLimitState = { retried: false };
  if (!Number.isSafeInteger(attempts) || attempts < 1) throw new Error("Invalid transport attempt budget");

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (options.signal?.aborted) throw new DOMException("The operation was aborted", "AbortError");
    const controller = new AbortController();
    const abort = () => controller.abort();
    options.signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, timeout);

    try {
      let billedAttempt:number|void=undefined;
      const { response } = await sendWithThinkingCompatibility(config, {
        effort: options.reasoningEffort, initial: payload.providerParameters ?? {}, signal: controller.signal,
        maxTokens: payload.max_tokens ?? config.maxTokens, stream: false,
        send: outputLimitSender(payload.max_tokens, controller.signal, async (parameters, limit) => {
        payload.max_tokens = limit;
        if (isExperienceModelRequest()) billedAttempt=await reserveExperienceAttempt(); return modelFetch(apiUrl(config.baseUrl, anthropic), {
        method: "POST",
        headers: apiHeaders(config.apiKey, anthropic),
        body: JSON.stringify(wirePayload({ ...payload, providerParameters: parameters }, model, anthropic, config.baseUrl)),
        signal: controller.signal,
        }); }, outputLimitState),
      });

      if (response.ok) {
        const data = await response.json();
        await experienceUsageRecorder(billedAttempt)(data.usage);
        return { success: true, data: anthropic ? normalizeAnthropicResponse(data) : data };
      }
      if (response.status === 401) return { success: false, message: "API 密钥无效或已过期", status: 401 };
      const detail = (await response.text().catch(() => "")).slice(0, 200);
      if (response.status === 429 && attempt < attempts - 1) {
        await waitForRetry(RETRY_DELAY * (attempt + 1), options.signal);
        continue;
      }
      if (attempt < attempts - 1 && response.status >= 500) {
        await waitForRetry(RETRY_DELAY, options.signal);
        continue;
      }
      return { success: false, message: `API 调用失败 (HTTP ${response.status})${detail ? `: ${detail}` : ""}`, status: response.status };
    } catch (error) {
      if (error instanceof ExperienceError) throw error;
      if (error instanceof ThinkingCompatibilityError) return { success: false, message: error.message };
      if (error instanceof DOMException && error.name === "AbortError") {
        if (options.signal?.aborted) throw error;
        if (attempt < attempts - 1) continue;
        return { success: false, message: "请求超时，请稍后重试" };
      }
      if (attempt < attempts - 1) {
        await waitForRetry(RETRY_DELAY, options.signal);
        continue;
      }
      return { success: false, message: "无法连接到 AI 服务" };
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", abort);
    }
  }

  return { success: false, message: "重试次数已用完" };
}

export async function callLLMStream(
  messages: LLMMessage[],
  config: LLMRuntimeConfig,
  options: { signal?: AbortSignal; maxTokens?: number; timeoutMs?: number; reasoningEffort?: ReasoningEffort;
    responseFormat?: LLMResponseFormat; includeUsage?: boolean; temperature?: number; useProviderOutputLimit?: boolean;
    tools?: ModelTool[]; retryTransientHttp?: boolean } = {},
): Promise<ReadableStream<Uint8Array>> {
  const anthropic = modelApiStyle(config) === 'anthropic';
  const host = new URL(config.baseUrl).hostname;
  const experience = enforceExperienceInput(messages);
  const alibaba = host === "dashscope.aliyuncs.com" || host.endsWith(".maas.aliyuncs.com");
  const lifetime = createRequestLifetime(options.signal, options.timeoutMs ?? 120_000);

  try {
    let billedAttempt:number|void=undefined;
    const payload: LLMPayload = {
      model: config.modelId,
      messages,
      max_tokens: outputTokenBudget({ modelId: config.modelId, ceiling: experience ? Math.min(config.maxTokens,experienceOutputLimit() ?? 16000) : config.maxTokens,
        inputChars: messageTextSize(messages), requested: options.maxTokens }),
      stream: true,
      ...(options.tools?.length ? {tools:options.tools} : {}),
      ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
      ...(options.responseFormat ? { response_format: options.responseFormat } : {}),
      ...((options.includeUsage || experience) && (alibaba || ["api.deepseek.com", "api.openai.com", "openrouter.ai"].includes(host))
        ? { stream_options: { include_usage: true as const } } : {}),
      providerParameters: reasoningOptions(config, options.reasoningEffort),
    };
    if (options.useProviderOutputLimit && (experienceFreeModelId() || !experience
      && options.reasoningEffort !== 'none')) payload.max_tokens = config.maxTokens;
    const { response, parameters } = await sendWithThinkingCompatibility(config, {
      effort: options.reasoningEffort, initial: payload.providerParameters ?? {}, signal: lifetime.signal,
      maxTokens: payload.max_tokens ?? config.maxTokens, stream: true,
      send: outputLimitSender(payload.max_tokens, lifetime.signal, async (parameters, limit) => {
        payload.max_tokens = limit;
        const beforeSend = isExperienceModelRequest() ? async () => { billedAttempt = await reserveExperienceAttempt(); } : undefined;
        const dispatch = () => retryModelConnection(() => modelFetch(apiUrl(config.baseUrl, anthropic), {
          method: "POST",
          headers: apiHeaders(config.apiKey, anthropic),
          body: JSON.stringify(wirePayload({ ...payload, providerParameters: parameters }, config.modelId, anthropic, config.baseUrl)),
          signal: lifetime.signal,
        }), lifetime.signal, beforeSend);
        let res = await dispatch();
        // One bounded pre-stream retry on transient upstream overload/gateway failures (never 401/403/400).
        // Shared experience accounts only retry gateway blips (502/504) so 429/503 aren't amplified; BYOK retries 429/502/503/504.
        const retryStatuses = !options.retryTransientHttp ? []
          : isExperienceModelRequest() ? [502, 504] : [429, 502, 503, 504];
        if (retryStatuses.includes(res.status) && !lifetime.signal.aborted) {
          await res.body?.cancel().catch(() => {});
          await waitForRetry(800, lifetime.signal);
          res = await dispatch();
        }
        return res;
      }),
    });
    observeNativeGeneration({ type: "request", at: Date.now(), modelId: config.modelId, providerHost: host,
      maxTokens: payload.max_tokens, reasoningEffort: typeof parameters.reasoning_effort === 'string' ? parameters.reasoning_effort : undefined,
      enableThinking: typeof parameters.enable_thinking === 'boolean' ? parameters.enable_thinking : undefined,
      thinkingBudget: typeof parameters.thinking_budget === 'number' ? parameters.thinking_budget : undefined });

    if (!response.ok || !response.body) {
      const detail = (await response.text().catch(() => "")).slice(0, 200);
      lifetime.signal.throwIfAborted();
      throw new LLMServiceError(`HTTP ${response.status}${detail ? `: ${detail}` : ""}`, response.status);
    }
    const body = protectResponseStream(response.body, lifetime);
    const normalized=anthropic ? normalizeAnthropicStream(body) : host==='openrouter.ai' ? normalizeOpenRouterStream(body) : body;
    return experience ? observeExperienceUsageStream(normalized,experienceUsageRecorder(billedAttempt)) : normalized;
  } catch (error) {
    lifetime.dispose();
    lifetime.abort();
    if (options.signal?.aborted) throw new DOMException("The operation was aborted", "AbortError");
    throw error;
  }
}

function wirePayload(payload: LLMPayload, model: string, anthropic: boolean, baseUrl: string): ParameterMap {
  const { providerParameters = {}, ...base } = payload;
  const wire: ParameterMap = anthropic ? toAnthropicPayload(base, model) : { ...base, model };
  const result = { ...wire, ...providerParameters };
  if (!anthropic && new URL(baseUrl).hostname === 'api.openai.com'
    && /^(?:o[134](?:-|$)|gpt-[56](?:[.-]|$))/.test(model) && result.max_tokens !== undefined) {
    result.max_completion_tokens = result.max_tokens;
    delete result.max_tokens;
  }
  if (wire.output_config && providerParameters.output_config) {
    result.output_config = { ...wire.output_config as ParameterMap, ...providerParameters.output_config as ParameterMap };
  }
  const thinking = providerParameters.thinking as { type?: string } | undefined;
  if (anthropic && thinking?.type && thinking.type !== 'disabled') delete result.temperature;
  return result;
}

function apiUrl(baseUrl: string, anthropic: boolean): string {
  return `${baseUrl.replace(/\/$/, "")}${anthropic ? "/messages" : "/chat/completions"}`;
}

function apiHeaders(apiKey: string, anthropic: boolean): HeadersInit {
  return anthropic
    ? { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "Content-Type": "application/json" }
    : { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" };
}

function toAnthropicPayload(payload: LLMPayload, model: string) {
  const system: string[] = [];
  const messages = payload.messages.flatMap((message) => {
    if (message.role === "system") {
      system.push(contentAsText(message.content));
      return [];
    }
    if (!['user','assistant','tool'].includes(message.role)) return [];
    return [anthropicToolMessage(message,toAnthropicContent(message.content))];
  });
  const responseFormat = payload.response_format;
  if (responseFormat?.type === "json_object") system.push("Return only a valid JSON object, with no markdown or surrounding text.");
  const outputConfig = responseFormat?.type === "json_schema"
    ? { format: { type: "json_schema", schema: responseFormat.json_schema.schema } }
    : undefined;

  return {
    model,
    messages,
    ...(system.length ? { system: system.filter(Boolean).join("\n\n") } : {}),
    max_tokens: payload.max_tokens || 8192,
    ...(payload.temperature !== undefined ? { temperature: payload.temperature } : {}),
    ...(payload.stream ? { stream: true } : {}),
    ...(outputConfig ? { output_config: outputConfig } : {}),
    ...(payload.tools?{tools:anthropicToolDefinitions(payload.tools)}:{}),
  };
}

function contentAsText(content: string | unknown[]): string {
  if (typeof content === "string") return content;
  return content.map((item) => {
    if (!item || typeof item !== "object") return "";
    const part = item as { type?: string; text?: unknown };
    return part.type === "text" && typeof part.text === "string" ? part.text : "";
  }).filter(Boolean).join("\n");
}

function toAnthropicContent(content: string | unknown[]): string | Record<string, unknown>[] {
  if (typeof content === "string") return content;
  return content.flatMap((item): Record<string, unknown>[] => {
    if (!item || typeof item !== "object") return [];
    const part = item as {
      type?: string;
      text?: unknown;
      image_url?: { url?: unknown };
      source?: Record<string, unknown>;
    };
    if (part.type === "text" && typeof part.text === "string") {
      return [{ type: "text", text: part.text }];
    }
    if (part.type === "image_url" && typeof part.image_url?.url === "string") {
      const url = part.image_url.url;
      const dataUrl = /^data:(image\/(?:jpeg|png|gif|webp));base64,([\s\S]+)$/.exec(url);
      return dataUrl
        ? [{ type: "image", source: { type: "base64", media_type: dataUrl[1], data: dataUrl[2] } }]
        : [{ type: "image", source: { type: "url", url } }];
    }
    if (part.type === "image" && part.source) return [{ type: "image", source: part.source }];
    return [];
  });
}

function normalizeAnthropicResponse(value: unknown) {
  const response = value as { content?: { type?: string; text?: string }[]; stop_reason?: string | null };
  const toolCalls=anthropicResponseTools(response.content||[]);
  return {
    choices: [{
      finish_reason: response.stop_reason || null,
      message: { content: response.content?.filter((part) => part.type === "text").map((part) => part.text || "").join("\n") || "",
        ...(toolCalls.length?{tool_calls:toolCalls,providerContent:response.content}:{}) },
    }],
  };
}

export async function callLLMText(
  messages: LLMMessage[],
  config: LLMRuntimeConfig,
  options: {
    signal?: AbortSignal;
    maxTokens?: number;
    temperature?: number;
    timeout?: number;
    responseFormat?: LLMResponseFormat;
    transportAttempts?: number;
    reasoningEffort?: ReasoningEffort;
    /** A bounded connection probe can succeed even when its default reasoning consumes the reply budget. */
    acceptEmptyOnLength?: boolean;
    useProviderOutputLimit?: boolean;
    tools?:ModelTool[];
  } = {},
): Promise<LLMTextResult> {
  const result = await callLLM({
    messages,
    temperature: options.temperature ?? 0.1,
    max_tokens: options.maxTokens,
    response_format: options.responseFormat,
    ...(options.tools?{tools:options.tools}:{}),
    providerParameters: reasoningOptions(config, options.reasoningEffort),
  }, config, { timeout: options.timeout || 120_000, signal: options.signal, transportAttempts: options.transportAttempts,
    reasoningEffort: options.reasoningEffort, useProviderOutputLimit: options.useProviderOutputLimit });
  if (!result.success) throw new LLMServiceError(result.message || "AI 服务请求失败", result.status);

  const data = result.data as {
    choices?: { finish_reason?: string | null; message?: { content?: unknown;tool_calls?:unknown;providerContent?:unknown[] } }[];
  };
  const choice = data.choices?.[0];
  if(options.tools&&choice?.message?.tool_calls){
    if(['length','max_tokens','content_filter'].includes(choice.finish_reason||''))throw new Error('工具调用输出不完整');
    const toolCalls=parseModelToolCalls(choice.message.tool_calls);
    const content=typeof choice.message.content==='string'?choice.message.content:'';
    return {content,finishReason:choice.finish_reason||null,toolCalls,
      assistantMessage:{role:'assistant',content,tool_calls:toolCalls,...(choice.message.providerContent?{providerContent:choice.message.providerContent}:{})}};
  }
  const exhaustedProbe = options.acceptEmptyOnLength && ['length', 'max_tokens'].includes(choice?.finish_reason || '');
  if (typeof choice?.message?.content !== "string" || (!choice.message.content.trim() && !exhaustedProbe)) {
    throw new LLMServiceError("AI 返回了空内容");
  }
  return { content: choice.message.content.trim(), finishReason: choice.finish_reason || null };
}

export async function recognizeImage(
  imageBase64: string,
  mimeType: string,
  config: LLMRuntimeConfig,
  signal?: AbortSignal,
): Promise<LLMResponse> {
  const result = await callLLM({
    messages: [
      { role: "system", content: IMAGE_RECOGNITION_PROMPT },
      {
        role: "user",
        content: [
          { type: "image_url", image_url: { url: `data:${mimeType};base64,${imageBase64}` } },
          { type: "text", text: "请识别这张图片中的图表，自动判断图表类型并转换为标准的 Mermaid 代码。" },
        ],
      },
    ],
    temperature: 0.2,
    max_tokens: 4096,
  }, config, { timeout: 120_000, signal });

  if (!result.success) return result;
  const data = result.data as { choices?: { message?: { content?: string } }[] };
  const answer = data.choices?.[0]?.message?.content?.trim() || "";
  if (answer === "NOT_A_DIAGRAM") return { success: true, data: { format: "visual" } };
  const mermaidCode = extractMermaidCode(answer);
  return mermaidCode.trim()
    ? { success: true, data: { mermaid_code: mermaidCode, format: "mermaid" } }
    : { success: false, message: "AI 返回的内容不是有效的 Mermaid 代码" };
}

export async function generateMermaid(
  prompt: string,
  directionMode: string,
  config: LLMRuntimeConfig,
  signal?: AbortSignal,
  preferences: { detailLevel?: DiagramDetailLevel; currentTitle?: string; currentCode?: string; reasoningEffort?: ReasoningEffort } = {},
): Promise<LLMResponse> {
  const result = await callLLM({
    messages: mermaidMessages(prompt, directionMode, preferences),
    temperature: 0.7,
    max_tokens: outputTokenBudget({ modelId: config.modelId, ceiling: config.maxTokens,
      inputChars: prompt.length + (preferences.currentCode?.length ?? 0) }),
    providerParameters: reasoningOptions(config, preferences.reasoningEffort ?? 'default'),
  }, config, { timeout: nativeGenerationTimeoutMs(preferences.reasoningEffort ?? 'default'), signal,
    reasoningEffort: preferences.reasoningEffort ?? 'default', useProviderOutputLimit: true });

  if (!result.success) return result;
  const data = result.data as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content?.trim() || '';
  return extractMermaidCode(content).trim()
    ? { success: true, data: mermaidResult(content, prompt, preferences) }
    : { success: false, message: "AI 未能生成有效的 Mermaid 代码" };
}

export async function chatEdit(
  graphState: Record<string, unknown>,
  instruction: string,
  config: LLMRuntimeConfig,
  mode = "chat_incremental",
  signal?: AbortSignal,
): Promise<LLMResponse> {
  const baseContent = `mode: ${mode}\ngraph_state: ${JSON.stringify(graphState)}\n\ninstruction: "${instruction}"`;
  let userContent = baseContent;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = await callLLM({
      messages: [
        { role: "system", content: getIncrementalEditPrompt() },
        { role: "user", content: userContent },
      ],
      temperature: 0.1,
      max_tokens: 4096,
    }, config, { timeout: 120_000, signal });
    if (!result.success) return result;

    const data = result.data as { choices?: { message?: { content?: string } }[] };
    let raw = data.choices?.[0]?.message?.content?.trim() || "";
    if (raw.startsWith("```")) raw = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");

    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.operations) return { success: true, data: parsed };
      userContent = `${baseContent}\n\n请确保返回内容包含 operations 数组，并且只输出纯 JSON。`;
    } catch {
      userContent = `${baseContent}\n\n上次输出无法解析为 JSON，请只输出纯 JSON。`;
    }
  }
  return { success: false, message: "AI 返回的编辑结果无法解析" };
}

export async function editDiagramSemantics(
  document: DiagramDocument,
  instruction: string,
  config: LLMRuntimeConfig,
  signal?: AbortSignal,
): Promise<DiagramSemanticDiff> {
  const context = JSON.stringify({
    kind: document.kind,
    intent: document.intent,
    semantic: document.semantic,
    constraints: { locks: document.constraints.locks, order: document.constraints.order },
  });
  let repair = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = await callLLMText([
      { role: "system", content: getDiagramEditPrompt(document.kind) },
      { role: "user", content: `current_document: ${context}\n\ninstruction: ${instruction}${repair}` },
    ], config, {
      signal,
      maxTokens: Math.min(config.maxTokens, 6_000),
      temperature: 0.1,
      timeout: 120_000,
      responseFormat: { type: "json_object" },
    });
    try {
      return parseDiagramDiff(result.content);
    } catch (error) {
      repair = `\n\n上一次操作 JSON 未通过协议校验：${error instanceof Error ? error.message.slice(0, 500) : "未知错误"}。请重新输出完整 JSON。`;
    }
  }
  throw new LLMServiceError("AI 返回的语义修改不符合协议");
}
