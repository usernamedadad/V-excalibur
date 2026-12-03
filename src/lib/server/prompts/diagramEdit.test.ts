import { describe, expect, it } from "vitest";
import { getDiagramEditPrompt } from "./diagramEdit";

describe("getDiagramEditPrompt", () => {
  it("allows semantic changes while explicitly banning geometry and style", () => {
    const prompt = getDiagramEditPrompt("class");

    expect(prompt).toContain('"op":"update-node"');
    expect(prompt).toContain('"op":"remove-container"');
    expect(prompt).toContain("禁止输出 x、y、width、height");
    expect(prompt).toContain("保持当前 class 图的专业语法");
  });
});
