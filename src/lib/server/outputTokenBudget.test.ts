import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OUTPUT_TOKEN_HARD_LIMIT, outputTokenBudget, systemOutputTokenLimit, customOutputTokenLimit } from "./outputTokenBudget";

beforeEach(() => {
  vi.stubEnv("LLM_CUSTOM_MAX_TOKENS", "");
  vi.stubEnv("LLM_MAX_TOKENS", "12000");
  vi.stubEnv("LLM_MODEL_OUTPUT_LIMITS", "{}");
  vi.stubEnv("LLM_MODEL_PLANNING_FLOORS", "{}");
});
afterEach(() => vi.unstubAllEnvs());
const input = { modelId: "test-model", ceiling: 12000, inputChars: 0 };

it('separates BYOK ceilings, preserves explicit legacy config and leaves shared policy unchanged', () => {
  expect(customOutputTokenLimit('test-model')).toBe(12000);
  vi.stubEnv('LLM_CUSTOM_MAX_TOKENS', '64000');
  expect(customOutputTokenLimit('test-model')).toBe(64000);
  expect(systemOutputTokenLimit('test-model')).toBe(12000);
  vi.stubEnv('LLM_CUSTOM_MAX_TOKENS', '999999');
  expect(customOutputTokenLimit('test-model')).toBe(200000);
  vi.stubEnv('LLM_CUSTOM_MAX_TOKENS', ''); vi.stubEnv('LLM_MAX_TOKENS', '');
  expect(customOutputTokenLimit('test-model')).toBe(64000);
  expect(systemOutputTokenLimit('test-model')).toBe(8192);
});

describe("server-owned output budget", () => {
  it.each(["constructor", "toString", "__proto__"])("uses a finite ordinary budget for unknown model ID %s", modelId => {
    expect(outputTokenBudget({ ...input, modelId, task: "diagram-plan" })).toBe(8192);
  });
  it("reserves planning output for the verified reasoning model without changing ordinary generation", () => {
    const reasoning = { ...input, modelId: "deepseek-v4.1-flash" };
    expect(outputTokenBudget({ ...reasoning, task: "diagram-plan" })).toBe(12000);
    expect(outputTokenBudget(reasoning)).toBe(8192);
    expect(outputTokenBudget({ ...input, task: "diagram-plan" })).toBe(8192);
    expect(outputTokenBudget({ ...reasoning, task: "diagram-plan", requested: 16 })).toBe(16);
    expect(outputTokenBudget({ ...reasoning, task: "diagram-plan", ceiling: 9000 })).toBe(9000);
  });
  it("does not raise system or per-model ceilings to satisfy a planning floor", () => {
    const reasoning = { ...input, modelId: "deepseek-v4.1-flash", task: "diagram-plan" as const };
    vi.stubEnv("LLM_MODEL_OUTPUT_LIMITS", '{"deepseek-v4.1-flash":6000}');
    expect(outputTokenBudget(reasoning)).toBe(6000);
    vi.stubEnv("LLM_MAX_TOKENS", "4096");
    expect(outputTokenBudget(reasoning)).toBe(4096);
  });
  it("keeps operator planning floors configurable and below the unchanged task limit", () => {
    const reasoning = { ...input, modelId: "deepseek-v4.1-flash", task: "diagram-plan" as const };
    vi.stubEnv("LLM_MODEL_PLANNING_FLOORS", '{"deepseek-v4.1-flash":10000,"test-model":999999}');
    expect(outputTokenBudget(reasoning)).toBe(10000);
    expect(outputTokenBudget({ ...input, task: "diagram-plan" })).toBe(12000);
    vi.stubEnv("LLM_MODEL_PLANNING_FLOORS", "invalid-json");
    expect(outputTokenBudget(reasoning)).toBe(12000);
    vi.stubEnv("LLM_MODEL_PLANNING_FLOORS", '{"deepseek-v4.1-flash":-1}');
    expect(outputTokenBudget(reasoning)).toBe(12000);
  });
  it("scales with text size without exceeding planning or runtime ceilings", () => {
    expect(outputTokenBudget(input)).toBe(8192);
    expect(outputTokenBudget({ ...input, inputChars: 16000 })).toBe(9192);
    expect(outputTokenBudget({ ...input, inputChars: 1000000, task: "diagram-plan" })).toBe(12000);
    expect(outputTokenBudget({ ...input, inputChars: 1000000, ceiling: 4096 })).toBe(4096);
  });
  it("preserves smaller chain budgets and clamps explicit oversized requests", () => {
    expect(outputTokenBudget({ ...input, requested: 16 })).toBe(16);
    expect(outputTokenBudget({ ...input, requested: 1800 })).toBe(1800);
    expect(outputTokenBudget({ ...input, requested: 999999 })).toBe(12000);
  });
  it("uses model-specific operator limits, never above the global ceiling", () => {
    vi.stubEnv("LLM_MODEL_OUTPUT_LIMITS", '{"test-model":4096,"other":999999}');
    expect(systemOutputTokenLimit("test-model")).toBe(4096);
    expect(outputTokenBudget(input)).toBe(4096);
    expect(systemOutputTokenLimit("other")).toBe(12000);
    expect(systemOutputTokenLimit("unknown")).toBe(12000);
  });
  it.each(["NaN", "-1", "0", "Infinity", "1.5", ""]) ("bounds invalid internal ceilings %s", (value) => {
    vi.stubEnv("LLM_MAX_TOKENS", value);
    expect(systemOutputTokenLimit("test-model")).toBe(8192);
  });
  it("retains a hard server ceiling and safe fallback for malformed overrides", () => {
    vi.stubEnv("LLM_MAX_TOKENS", "999999");
    vi.stubEnv("LLM_MODEL_OUTPUT_LIMITS", "invalid-json");
    expect(systemOutputTokenLimit("test-model")).toBe(OUTPUT_TOKEN_HARD_LIMIT);
    expect(outputTokenBudget({ ...input, ceiling: 999999, requested: 999999 })).toBe(OUTPUT_TOKEN_HARD_LIMIT);
    expect(outputTokenBudget({ ...input, inputChars: NaN, ceiling: NaN })).toBe(8192);
  });
});
