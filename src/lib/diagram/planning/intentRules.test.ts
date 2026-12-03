import { describe, expect, it } from "vitest";
import { analyzeIntentRules } from "./intentRules";

describe("analyzeIntentRules", () => {
  it("prioritizes explicit natural language detail over generation preferences", () => {
    expect(analyzeIntentRules("详细展开服务调用", { detailLevel: "overview" }).detailLevel).toBe("detailed");
    expect(analyzeIntentRules("只要简洁总览", { detailLevel: "detailed" }).detailLevel).toBe("overview");
  });
  it("honors an explicitly requested flowchart even for RAG", () => {
    const intent = analyzeIntentRules("用流程图展示 RAG 工作原理");

    expect(intent.kind).toBe("flowchart");
    expect(intent.userSelectedKind).toBe(true);
    expect(intent.confidence).toBe(1);
  });

  it("infers architecture for a generic microservice request", () => {
    const intent = analyzeIntentRules("展示网关、订单服务和消息队列之间的关系");

    expect(intent.kind).toBe("architecture");
    expect(intent.userSelectedKind).toBe(false);
  });

  it("applies UI overrides before language rules", () => {
    const intent = analyzeIntentRules("画一个系统架构图", { kind: "sequence", direction: "RL", detailLevel: "overview" });

    expect(intent).toMatchObject({ kind: "sequence", direction: "RL", detailLevel: "overview", userSelectedKind: true });
  });
});
