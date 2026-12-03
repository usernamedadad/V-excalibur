import { describe, expect, it } from "vitest";
import { clampAIWidth } from "./useEditorPanelWidth";

describe("AI panel width budget", () => {
  it("enlarges the default UI by 10 percent while keeping canvas room", () => {
    expect(clampAIWidth(NaN, 1440)).toBe(396);
    expect(clampAIWidth(360, 1280)).toBe(360);
  });
  it("bounds extreme or stored widths", () => {
    expect(clampAIWidth(100, 1440)).toBe(330);
    expect(clampAIWidth(900, 1920)).toBe(616);
    expect(clampAIWidth(560, 1024)).toBe(424);
    expect(clampAIWidth(560, 900)).toBe(330);
  });
});
