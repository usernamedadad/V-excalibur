import { describe, expect, it } from "vitest";
import { MERMAID_APPEARANCES, mermaidAppearanceConfig, mermaidDiagramConfig, parseMermaidAppearance } from "./mermaidAppearance";

describe("Mermaid appearance", () => {
  it("falls back safely for missing or invalid stored choices", () => {
    expect(parseMermaidAppearance(null)).toBe("studio");
    expect(parseMermaidAppearance("invalid")).toBe("studio");
    expect(parseMermaidAppearance("sketch")).toBe("sketch");
  });
  it.each(MERMAID_APPEARANCES)("uses a consistent official theme for %s", appearance => {
    expect(mermaidAppearanceConfig(appearance).theme).toBe("base");
    expect(mermaidAppearanceConfig(appearance).themeVariables.edgeLabelBackground).toBe("#ffffff");
  });
  it("uses a repeatable hand-drawn look only when explicitly selected", () => {
    expect(mermaidAppearanceConfig("studio").look).toBe("neo");
    expect(mermaidAppearanceConfig("sketch")).toMatchObject({ look: "handDrawn", handDrawnSeed: 7 });
  });
  it("keeps thumbnail and editor rendering script-safe with the same diagram configuration", () => {
    expect(mermaidDiagramConfig("studio").securityLevel).toBe("antiscript");
    expect(mermaidDiagramConfig("studio").sequence.messageMargin).toBe(38);
  });
});
