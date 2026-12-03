import { describe, expect, it } from "vitest";
import { mermaidDiagramBody, mermaidTitle, withMermaidTitle } from "./mermaidMetadata";
import { extractMermaidCode, fixMermaidLineBreaks } from "./mermaidUtils";
import { convertMermaidDirection } from "./converter/applyElements";

describe("Mermaid title metadata", () => {
  it.each(["工作流", 'Title "quoted"', "line\nbreak", "A-->B; <script>alert(1)</script>"])(
    "stores %s as a JSON comment, not as a graph node", title => {
      const code = withMermaidTitle("flowchart TD\nA --> B", title);
      expect(mermaidTitle(code)).toBe(title.replace(/\s+/g, " "));
      expect(mermaidDiagramBody(code)).toBe("flowchart TD\nA --> B");
      expect(code.split("\n")).toHaveLength(3);
    },
  );
  it("preserves titles through fenced extraction, normalization and direction changes", () => {
    const code = withMermaidTitle("graph TD\nA --> B", "My diagram");
    const extracted = extractMermaidCode(`\`\`\`mermaid\n${code}\n\`\`\``);
    expect(mermaidTitle(fixMermaidLineBreaks(extracted))).toBe("My diagram");
    expect(mermaidTitle(convertMermaidDirection(extracted, "LR"))).toBe("My diagram");
    expect(mermaidDiagramBody(convertMermaidDirection(extracted, "LR"))).toBe("graph LR\nA --> B");
  });
  it("leaves legacy code and non-flowchart syntax unchanged", () => {
    const code = "sequenceDiagram\nA->>B: read";
    expect(withMermaidTitle(code)).toBe(code);
    expect(mermaidDiagramBody(withMermaidTitle(code, "Calls"))).toBe(code);
    expect(convertMermaidDirection(withMermaidTitle(code, "Calls"), "LR"))
      .toBe(withMermaidTitle(code, "Calls"));
  });
  it("does not accept objects or malformed title metadata", () => {
    expect(mermaidTitle('%% AutoFlow title: {"title":"bad"}\nflowchart TD')).toBeUndefined();
    expect(mermaidTitle("%% AutoFlow title: unquoted\nflowchart TD")).toBeUndefined();
    expect(mermaidDiagramBody("%% AutoFlow title: unquoted")).toBe("");
    expect(withMermaidTitle(withMermaidTitle("flowchart TD", "Old"), "New"))
      .toBe('%% AutoFlow title: "New"\nflowchart TD');
  });
});
