/** Default delegates to the configured endpoint; it does not promise thinking is enabled. */
export type ReasoningEffort = "default" | "none" | "on" | "low";

/** One ordinary drawing mode; provider compatibility stays in the transport. */
export const DRAWING_REASONING_EFFORT = 'default' as const;

/** Ordinary requests retain provider defaults. Explicit legacy API values remain compatible. */
export function parseReasoningEffort(value: string | null): ReasoningEffort {
  if (value === "none") return "none";
  return value === "low" || value === "on" ? "on" : "default";
}

/** Provider-default thinking can legitimately precede scene output for several minutes. */
export function nativeGenerationTimeoutMs(effort: ReasoningEffort): number {
  return effort === "default" || effort === "on" || effort === "low" ? 1_800_000 : 300_000;
}
