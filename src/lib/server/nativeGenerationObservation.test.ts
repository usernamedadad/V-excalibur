import { expect, it } from "vitest";
import { observeNativeGeneration, observeNativeUsage, observeNativeTermination, withNativeGenerationObservation, type NativeGenerationObservation } from "./nativeGenerationObservation";

it("keeps overlapping observations scoped to their own request", async () => {
  const a: NativeGenerationObservation[] = [], b: NativeGenerationObservation[] = [];
  await Promise.all([a, b].map((events, index) => withNativeGenerationObservation(event => events.push(event), async () => {
    await Promise.resolve();
    observeNativeGeneration({ type: "content", at: 0, text: String(index) });
  })));
  expect(a).toEqual([{ type: "content", at: 0, text: "0" }]);
  expect(b).toEqual([{ type: "content", at: 0, text: "1" }]);
  observeNativeGeneration({ type: "content", at: 0, text: "outside" });
  expect(a).toHaveLength(1);
});

it("retains only numeric usage, never arbitrary provider fields or reasoning text", () => {
  const events: NativeGenerationObservation[] = [];
  withNativeGenerationObservation(event => events.push(event), () => observeNativeUsage({
    prompt_tokens: 12, completion_tokens: 30, reasoning_content: "private", apiKey: "secret",
    completion_tokens_details: { reasoning_tokens: 8, untrusted_text: "private" },
  }));
  expect(events[0]).toMatchObject({ type: "usage", promptTokens: 12, completionTokens: 30, reasoningTokens: 8 });
  expect(JSON.stringify(events)).not.toMatch(/private|secret/);
});

it("observes only finite termination codes, without recording arbitrary provider text", () => {
  const events: NativeGenerationObservation[] = [];
  withNativeGenerationObservation(event => events.push(event), () => {
    for (const value of [null, undefined, "", { secret: "private" }, "length", "content_filter", "private-secret"]) observeNativeTermination(value);
  });
  expect(events.map(event => event.type === "termination" && event.finishReason)).toEqual(["length", "content_filter", "other"]);
  expect(JSON.stringify(events)).not.toMatch(/private|secret/);
  observeNativeTermination("stop");
  expect(events).toHaveLength(3);
});
