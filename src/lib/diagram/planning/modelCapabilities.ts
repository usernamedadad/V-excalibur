export type ModelProvider =
  | "openai"
  | "azure-openai"
  | "dashscope"
  | "deepseek"
  | "openrouter"
  | "gemini"
  | "compatible";

export type StructuredOutputMode = "json-schema" | "json-object" | "prompt-only";

export interface ModelCapabilities {
  provider: ModelProvider;
  structuredOutput: StructuredOutputMode;
  supportsStreaming: boolean;
}

const OPENAI_SCHEMA_MODELS = /^(?:gpt-4o|gpt-4\.1|gpt-5|o1|o3|o4)(?:-|$)/i;

export function detectModelCapabilities(baseUrl: string, modelId: string): ModelCapabilities {
  const hostname = safeHostname(baseUrl);
  const provider = detectProvider(hostname);
  let structuredOutput: StructuredOutputMode = "prompt-only";

  if ((provider === "openai" || provider === "azure-openai") && OPENAI_SCHEMA_MODELS.test(modelId)) {
    structuredOutput = "json-schema";
  } else if (["openai", "azure-openai", "dashscope", "deepseek", "openrouter", "gemini"].includes(provider)) {
    structuredOutput = "json-object";
  }

  return { provider, structuredOutput, supportsStreaming: true };
}

function detectProvider(hostname: string): ModelProvider {
  if (hostname === "api.openai.com") return "openai";
  if (hostname.endsWith(".openai.azure.com")) return "azure-openai";
  if (hostname.includes("dashscope.aliyuncs.com")) return "dashscope";
  if (hostname.includes("deepseek.com")) return "deepseek";
  if (hostname.includes("openrouter.ai")) return "openrouter";
  if (hostname.includes("generativelanguage.googleapis.com")) return "gemini";
  return "compatible";
}

function safeHostname(baseUrl: string): string {
  try {
    return new URL(baseUrl).hostname.toLowerCase();
  } catch {
    return "";
  }
}
