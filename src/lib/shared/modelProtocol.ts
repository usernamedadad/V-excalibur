import { z } from "zod";
import { thinkingCapability } from './thinkingCapabilities';

export type ApiStyle = "openai" | "anthropic";
export type ParameterMap = Record<string, unknown>;
export const thinkingProtocols = ["auto", "reasoning-effort", "enable-thinking", "deepseek", "anthropic", "anthropic-legacy", "openrouter", "custom"] as const;
export type ThinkingProtocol = typeof thinkingProtocols[number];
export interface ThinkingConfig { protocol: ThinkingProtocol; on?: ParameterMap; off?: ParameterMap }
export interface ModelProtocolConfig { baseUrl: string; modelId?: string; apiStyle?: ApiStyle; thinking?: ThinkingConfig }

const reserved = new Set(["model", "messages", "system", "stream", "stream_options", "max_tokens", "max_completion_tokens",
  "max_output_tokens", "response_format", "tools", "tool_choice", "apiKey", "api_key", "headers", "baseUrl"]);
const unsafeKeys = new Set(["__proto__", "prototype", "constructor"]);

function validJson(value: unknown, depth = 0): boolean {
  if (depth > 4) return false;
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(item => validJson(item, depth + 1));
  if (typeof value !== "object") return false;
  return Object.entries(value).every(([key, item]) => !unsafeKeys.has(key) && validJson(item, depth + 1));
}

function validParameters(value: unknown): value is ParameterMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const params = value as ParameterMap;
  return validJson(params) && JSON.stringify(params).length <= 2048
  && Object.keys(value).every(key => !reserved.has(key))
  && (params.output_config === undefined || (params.output_config !== null && typeof params.output_config === "object" && !Array.isArray(params.output_config)
    && Object.keys(params.output_config).every(key => key === "effort")));
}
export const thinkingParametersSchema = z.custom<ParameterMap>(validParameters,
  "思考参数须为有效 JSON 对象（最多 2048 字符），不能覆盖模型、消息、输出上限或输出格式");

export const modelProtocolShape = {
  apiStyle: z.enum(["openai", "anthropic"]).optional(),
  // Accept older API clients without exposing manual parameters in the product UI.
  thinking: z.object({ protocol: z.enum(thinkingProtocols), on: thinkingParametersSchema.optional(), off: thinkingParametersSchema.optional() })
    .strict().refine(value => value.protocol !== "custom" || (value.on !== undefined && value.off !== undefined),
      "自定义协议需要同时填写开启和关闭参数").optional(),
};

export function modelApiStyle(config: ModelProtocolConfig): ApiStyle {
  if (config.apiStyle) return config.apiStyle;
  try { return new URL(config.baseUrl).hostname === "api.anthropic.com" ? "anthropic" : "openai"; }
  catch { return "openai"; }
}

export function thinkingProtocol(config: ModelProtocolConfig): Exclude<ThinkingProtocol, "auto"> {
  return thinkingCapability(config).protocol ?? 'custom';
}

export function thinkingPreset(protocol: Exclude<ThinkingProtocol, "auto">): { on: ParameterMap; off: ParameterMap } {
  switch (protocol) {
    case "enable-thinking": return { on: { enable_thinking: true }, off: { enable_thinking: false } };
    case "deepseek": return { on: { thinking: { type: "enabled" } }, off: { thinking: { type: "disabled" } } };
    case "anthropic": return { on: { thinking: { type: "adaptive" } }, off: { thinking: { type: "disabled" } } };
    case "anthropic-legacy": return { on: { thinking: { type: "enabled", budget_tokens: 4096 } }, off: { thinking: { type: "disabled" } } };
    case "openrouter": return { on: { reasoning: { enabled: true } }, off: { reasoning: { enabled: false } } };
    case "custom": return { on: {}, off: {} };
    default: return { on: { reasoning_effort: "medium" }, off: { reasoning_effort: "none" } };
  }
}
