import { describe, expect, it } from "vitest";
import { getFlowchartGenerationPrompt } from "./mermaidGeneration";

describe("Mermaid architecture generation contract", () => {
  it("allows actual boundaries and distinguishes grammar from execution semantics", () => {
    const prompt = getFlowchartGenerationPrompt("TD");
    expect(prompt).not.toContain("禁止 subgraph");
    expect(prompt).toContain("flowchart 是 Mermaid 的表达语法");
    expect(prompt).toContain("不把并列服务串成执行步骤");
    expect(prompt).toContain("API 网关是接入组件");
    expect(prompt).toContain("没有真实边界时不要机械添加分组");
    expect(prompt).toContain("标签简短");
    expect(prompt).toContain("[(数据库)]");
  });

  it.each(["TD", "LR", "BT", "RL"])("keeps the requested %s direction and other types", direction => {
    const prompt = getFlowchartGenerationPrompt(direction);
    expect(prompt).toContain(`flowchart ${direction}`);
    expect(prompt).toContain("sequenceDiagram");
    expect(prompt).toContain("classDiagram");
    expect(prompt).toContain("erDiagram");
    expect(prompt).toContain("mindmap");
    expect(prompt).toContain("分类要点不等于执行流程");
  });
  it('delegates decoration to the selected appearance while retaining explicit requested colors', () => {
    const prompt = getFlowchartGenerationPrompt('auto');
    expect(prompt).toContain('用户没有明确要求颜色时，不输出 classDef、style、linkStyle');
    expect(prompt).toContain('%% AutoFlow colors: preserve');
    expect(prompt).toContain('编辑已有图时保留原有颜色标记');
  });
});
