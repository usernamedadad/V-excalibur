import type { DiagramDocument } from "@/lib/diagram/ir/types";
import type { LLMRuntimeConfig } from "./requestModelConfig";

export interface DiagramDraftSettings {
  config: LLMRuntimeConfig;
  timeoutMs: number;
}

interface DiagramDraftEnvironment {
  LLM_BASE_URL?: string;
  LLM_DRAFT_MODEL_ID?: string;
  LLM_DRAFT_TIMEOUT_MS?: string;
}

/** A draft uses the same account and provider; only its model ID changes. */
export function resolveDiagramDraftSettings(
  config: LLMRuntimeConfig,
  environment: DiagramDraftEnvironment = process.env as DiagramDraftEnvironment,
): DiagramDraftSettings | null {
  const modelId = environment.LLM_DRAFT_MODEL_ID?.trim();
  const providerBaseUrl = environment.LLM_BASE_URL?.replace(/\/$/, "");
  if (!modelId || modelId === config.modelId || !providerBaseUrl || config.baseUrl !== providerBaseUrl) return null;
  const parsedTimeout = Number(environment.LLM_DRAFT_TIMEOUT_MS);
  const timeoutMs = Number.isSafeInteger(parsedTimeout) && parsedTimeout >= 5_000 && parsedTimeout <= 120_000
    ? parsedTimeout : 35_000;
  return { config: { ...config, modelId }, timeoutMs };
}

export function isUsableDiagramDraft(document: DiagramDocument): boolean {
  return document.semantic.nodes.length > 0 && !document.diagnostics.some((item) => item.severity === "error");
}
