import { MAX_CUSTOM_OUTPUT_TOKENS } from '../shared/outputTokens';
import { experienceOutputLimit } from './experience/modelPolicy';
// Shared policy is server-owned. Only BYOK accepts a visitor output budget.
export const OUTPUT_TOKEN_HARD_LIMIT = 131_072;
const DEFAULT_OUTPUT_LIMIT = 8192;
export const CUSTOM_OUTPUT_TOKEN_LIMIT = MAX_CUSTOM_OUTPUT_TOKENS;

/** BYOK is independent of the shared allowance; retain explicit legacy config. */
export function customOutputTokenLimit(modelId: string, requested?: number): number {
  const configured = positiveInteger(process.env.LLM_CUSTOM_MAX_TOKENS)
    ?? positiveInteger(process.env.LLM_MAX_TOKENS) ?? 64_000;
  const selected = positiveInteger(requested) ?? configured;
  let modelLimit = selected;
  try {
    modelLimit = positiveInteger(JSON.parse(process.env.LLM_MODEL_OUTPUT_LIMITS || '{}')?.[modelId]) ?? selected;
  } catch { /* Ignore malformed operator overrides. */ }
  return Math.min(selected, modelLimit, CUSTOM_OUTPUT_TOKEN_LIMIT);
}
// Verified provider usage includes reasoning in completion_tokens. A small
// prompt must not squeeze this model's semantic JSON into a ~8K total budget.
// This is a floor within existing limits, not a new ceiling or extra call.
const PLANNING_TOKEN_FLOORS = new Map([["deepseek-v4.1-flash", 12_000]]);

function positiveInteger(value: unknown): number | undefined {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isSafeInteger(number) && number > 0 ? number : undefined;
}

function planningTokenFloor(modelId: string): number {
  const fallback = PLANNING_TOKEN_FLOORS.get(modelId.toLowerCase()) ?? DEFAULT_OUTPUT_LIMIT;
  try {
    const floors = JSON.parse(process.env.LLM_MODEL_PLANNING_FLOORS || "{}");
    return positiveInteger(floors?.[modelId]) ?? fallback;
  } catch { return fallback; }
}

export function systemOutputTokenLimit(modelId: string): number {
  const globalLimit = positiveInteger(process.env.LLM_MAX_TOKENS) ?? DEFAULT_OUTPUT_LIMIT;
  let modelLimit = globalLimit;
  // Optional operator-owned ceilings for the exact model IDs supported by a provider.
  try {
    const limits = JSON.parse(process.env.LLM_MODEL_OUTPUT_LIMITS || "{}");
    modelLimit = positiveInteger(limits?.[modelId]) ?? globalLimit;
  } catch { /* Invalid internal overrides fall back to the bounded global policy. */ }
  return Math.min(globalLimit, modelLimit, OUTPUT_TOKEN_HARD_LIMIT);
}

export function outputTokenBudget(input: {
  modelId: string;
  ceiling: number;
  inputChars: number;
  task?: "generation" | "diagram-plan";
  requested?: number;
}): number {
  const ceiling = Math.min(experienceOutputLimit() ?? systemOutputTokenLimit(input.modelId),
    positiveInteger(input.ceiling) ?? DEFAULT_OUTPUT_LIMIT);
  // Preserve each existing chain's explicit smaller budget (connection probe,
  // analysis, edits, etc.). Size-based growth only applies within that ceiling.
  const taskLimit = input.task === "diagram-plan" ? 12_000 : OUTPUT_TOKEN_HARD_LIMIT;
  const chars = Number.isFinite(input.inputChars) ? Math.max(0, input.inputChars) : 0;
  const automatic = Math.max(DEFAULT_OUTPUT_LIMIT + Math.ceil(chars / 16),
    input.task === "diagram-plan" ? planningTokenFloor(input.modelId) : DEFAULT_OUTPUT_LIMIT);
  return Math.min(ceiling, taskLimit, positiveInteger(input.requested) ?? automatic);
}
