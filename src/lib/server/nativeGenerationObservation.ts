import { AsyncLocalStorage } from "node:async_hooks";

export type NativeGenerationObservation =
  | { type: "request"; at: number; modelId: string; providerHost: string; maxTokens?: number;
      reasoningEffort?: string; enableThinking?: boolean; thinkingBudget?: number }
  | { type: "content"; at: number; text: string }
  | { type: "termination"; at: number; finishReason: "stop" | "end_turn" | "length" | "max_tokens" | "content_filter" | "other" }
  | { type: "usage"; at: number; promptTokens?: number; completionTokens?: number; reasoningTokens?: number };

const storage = new AsyncLocalStorage<(event: NativeGenerationObservation) => void>();

/** An opt-in in-process probe; normal requests have no observer or persistence. */
export function withNativeGenerationObservation<T>(observer: (event: NativeGenerationObservation) => void, work: () => T): T {
  return storage.run(observer, work);
}

export function observeNativeGeneration(event: NativeGenerationObservation) {
  storage.getStore()?.(event);
}

/** Retain only a finite reason code, never arbitrary provider text or private reasoning. */
export function observeNativeTermination(value: unknown) {
  if (!storage.getStore() || typeof value !== "string" || !value) return;
  const known = ["stop", "end_turn", "length", "max_tokens", "content_filter"] as const;
  const finishReason = known.find(reason => reason === value) ?? "other";
  observeNativeGeneration({ type: "termination", at: Date.now(), finishReason });
}

export function observeNativeUsage(value: unknown) {
  if (!storage.getStore() || !value || typeof value !== "object") return;
  const usage = value as Record<string, unknown>;
  const details = usage.completion_tokens_details as Record<string, unknown> | undefined;
  const count = (input: unknown) => typeof input === "number" && Number.isSafeInteger(input) && input >= 0 ? input : undefined;
  observeNativeGeneration({ type: "usage", at: Date.now(), promptTokens: count(usage.prompt_tokens),
    completionTokens: count(usage.completion_tokens), reasoningTokens: count(details?.reasoning_tokens) });
}
