import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("settings has no user-facing output budget", () => {
  it("removes the field, its state/default and submission while retaining credential controls", () => {
    const source = readFileSync(new URL("./ModelSettingsDialog.tsx", import.meta.url), "utf8");
    expect(source).not.toMatch(/Max output tokens|maxTokens|max_output_tokens|131072|8192/);
    expect(source).not.toContain('t("settings.replaceKey")');
    expect(source).not.toContain("readOnly={keyReadOnly}");
    expect(source).toContain("keyRevisionRef.current += 1");
    expect(source).toContain('t("settings.test")');
    expect(source).toContain("saveLocalModelConfig");
  });
});
