import { describe, expect, it } from "vitest";
import { apiKeyFieldValue, apiKeyUpdate, SAVED_API_KEY_MASK } from "./savedApiKey";

describe("saved API key field", () => {
  it("shows a filled saved-key value after reloading without fetching the secret", () => {
    expect(apiKeyFieldValue("", true, false)).toBe(SAVED_API_KEY_MASK);
  });
  it("only becomes empty when the user explicitly starts replacement", () => {
    expect(apiKeyFieldValue("", true, true)).toBe("");
    expect(apiKeyFieldValue("", true, false)).toBe(SAVED_API_KEY_MASK);
  });
  it("retains a newly entered or revealed key in the field", () => {
    expect(apiKeyFieldValue("test-only-key", true, false)).toBe("test-only-key");
  });
  it("omits both masks and unchanged/revealed secrets from saves and tests", () => {
    expect(apiKeyUpdate(SAVED_API_KEY_MASK, false)).toEqual({});
    expect(apiKeyUpdate(SAVED_API_KEY_MASK, true)).toEqual({});
    expect(apiKeyUpdate("test-only-key", false)).toEqual({});
    expect(apiKeyUpdate("", true)).toEqual({});
  });
  it("only submits an explicitly entered replacement", () => {
    expect(apiKeyUpdate("  new-test-only-key  ", true)).toEqual({ apiKey: "new-test-only-key" });
  });
});
