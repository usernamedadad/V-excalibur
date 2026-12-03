import { describe, expect, it } from "vitest";
import { promptReuseAction } from "./composerPrompt";

describe("Composer sent prompt reuse", () => {
  it.each(["", "  \n"])('fills an empty draft %j without sending', (draft) => {
    expect(promptReuseAction(draft, "Draw a diagram", false)).toBe("fill");
  });
  it("requires confirmation before replacing a different draft", () => {
    expect(promptReuseAction("My unfinished changes", "Draw a diagram", false)).toBe("confirm");
  });
  it("can focus the same text without unnecessary confirmation", () => {
    expect(promptReuseAction("  first\nsecond  ", "  first\nsecond  ", false)).toBe("fill");
  });
  it.each(["", " \n"])('ignores blank history text %j', (prompt) => {
    expect(promptReuseAction("Keep this", prompt, false)).toBe("ignore");
  });
  it("does not change text while generation or ingestion is busy", () => {
    expect(promptReuseAction("", "Draw a diagram", true)).toBe("ignore");
  });
});
