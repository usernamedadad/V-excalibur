import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { evaluateExplicitRequirements, extractExplicitRequirements } from "./explicitRequirements";

describe("explicit positive requirements", () => {
  it("checks named topics and their descriptions on the same object without expanding the title", () => {
    const requirements = extractExplicitRequirements("基础知识：\n- 接口接入：HTTP API 与 SDK；鉴权\n- 上下文：Token 预算", "mindmap");
    expect(requirements.map(r => r.text)).toEqual(["接口接入", "上下文"]);
    const document = createDiagramDocument({ kind: "mindmap" });
    document.semantic.nodes = [
      { id: "api", kind: "topic", label: "接口接入", description: "HTTP API 与 SDK；鉴权" },
      { id: "context", kind: "topic", label: "上下文", description: "Token 预算" },
    ];
    expect(evaluateExplicitRequirements(requirements, document)).toEqual([]);
    document.semantic.nodes[0].label = "接口接入（基础能力）";
    expect(evaluateExplicitRequirements(requirements, document)).toEqual([]);
    document.semantic.nodes[0].description = "Token 预算";
    document.semantic.nodes[1].description = "HTTP API 与 SDK；鉴权";
    expect(evaluateExplicitRequirements(requirements, document)).toHaveLength(2);
    document.semantic.nodes = [{ id: "other", kind: "topic", label: "其他", description: "接口接入：HTTP API 与 SDK；鉴权；上下文：Token 预算" }];
    expect(evaluateExplicitRequirements(requirements, document)).toHaveLength(2);
  });

  it("keeps described actions as performed labels, not object description evidence", () => {
    const requirements = extractExplicitRequirements("操作：\n- 审核：人工确认\n- 归档：保存记录", "sequence");
    expect(requirements.every(r => !r.description && r.scope === "action")).toBe(true);
  });
  it("extracts a Chinese action list independently of its business domain", () => {
    const requirements = extractExplicitRequirements(
      "用时序图展示用户、订单服务、库存服务、支付服务完成一次正常结算：下单、库存预占、支付、确认订单和返回结果。包含订单服务校验订单的自调用。", "sequence");
    expect(requirements.map((item) => item.text)).toEqual(["下单", "库存预占", "支付", "确认订单", "返回结果"]);
    expect(requirements.every((item) => item.scope === "action")).toBe(true);
  });

  it("extracts cross-domain English and numbered lists", () => {
    expect(extractExplicitRequirements("Lab workflow steps: collect samples, calibrate instruments, and publish results.", "flowchart")
      .map((item) => item.text)).toEqual(["collect samples", "calibrate instruments", "publish results"]);
    expect(extractExplicitRequirements("必须包含以下阶段：\n1. 收集藏品\n2. 布置展厅\n3. 观众反馈", "flowchart")
      .map((item) => item.text)).toEqual(["收集藏品", "布置展厅", "观众反馈"]);
    expect(extractExplicitRequirements("Steps: collect samples, calibrate instruments, and publish results. Use synchronous calls.", "sequence")
      .map((item) => item.text)).toEqual(["collect samples", "calibrate instruments", "publish results"]);
  });

  it.each([
    "不要包含：广告、收费和会员。", "可选步骤：归档、邮件通知。", "示例：登记、审核。",
    "Optional steps:\n- archive\n- notify", "Exclude: charging, tracking, and advertising.",
    "Choose either: archive, notify or delete.", "例如下面的流程：\n1. 登记\n2. 审核",
  ])("does not promote excluded, optional or example content: %s", (prompt) => {
    expect(extractExplicitRequirements(prompt, "flowchart")).toEqual([]);
  });

  it("ignores code blocks and block quotes", () => {
    expect(extractExplicitRequirements("```text\n步骤：删除、上传\n```\n> 步骤：付款、清空", "flowchart")).toEqual([]);
  });

  it("does not turn visual instructions or structured signatures into diagram labels", () => {
    expect(extractExplicitRequirements("要求：\n1. 横向布局\n2. 使用蓝色配色", "flowchart")).toEqual([]);
    expect(extractExplicitRequirements("Fields: Author(id, name), Book(id, title)", "er")).toEqual([]);
  });

  it("does not invent enumerated requirements for a broad knowledge request", () => {
    expect(extractExplicitRequirements("帮我画一个 RAG 的架构图", "architecture")).toEqual([]);
    expect(extractExplicitRequirements("Draw a museum exhibition plan", "mindmap")).toEqual([]);
  });

  it("keeps extraction bounded and configurable", () => {
    expect(extractExplicitRequirements("阶段：登记、复核、归档", "flowchart", { maxItems: 2 }).map((item) => item.text))
      .toEqual(["登记", "复核"]);
  });

  it("does not count participant names, descriptions or assumptions as performed actions", () => {
    const document = createDiagramDocument({ kind: "sequence" });
    document.semantic.nodes = [{ id: "confirm", kind: "participant", label: "确认订单服务", description: "确认订单" }];
    document.diagnostics = [{ code: "model-assumption", severity: "info", message: "确认订单视为隐含执行" }];
    const requirements = extractExplicitRequirements("操作：确认订单、返回结果", "sequence");
    expect(evaluateExplicitRequirements(requirements, document)).toHaveLength(2);
    document.semantic.edges = [{ id: "self", kind: "call", sourceId: "confirm", targetId: "confirm", directed: true, label: "确认订单并返回结果" }];
    expect(evaluateExplicitRequirements(requirements, document)).toEqual([]);
  });

  it("checks entity lists against objects rather than message text", () => {
    const document = createDiagramDocument({ kind: "sequence" });
    document.semantic.nodes = [{ id: "a", kind: "participant", label: "Alpha" }];
    document.semantic.edges = [{ id: "self", kind: "call", sourceId: "a", targetId: "a", directed: true, label: "Beta" }];
    const requirements = extractExplicitRequirements("Participants: Alpha, Beta", "sequence");
    expect(requirements.every((item) => item.scope === "entity")).toBe(true);
    expect(evaluateExplicitRequirements(requirements, document)).toHaveLength(1);
  });

  it("does not equate identifiers or English substrings with visible concept labels", () => {
    const document = createDiagramDocument({ kind: "class" });
    document.semantic.nodes = [{ id: "Command", kind: "class", label: "MoveCommand" }];
    expect(evaluateExplicitRequirements(extractExplicitRequirements("Classes: Command, MoveCommand", "class"), document))
      .toHaveLength(1);
  });

  it("labels an unrecognized paraphrase as unverified rather than proving it is absent", () => {
    const document = createDiagramDocument({ kind: "flowchart" });
    document.semantic.nodes = [{ id: "a", kind: "process", label: "人工复核" }];
    const diagnostics = evaluateExplicitRequirements(extractExplicitRequirements("步骤：审核、归档", "flowchart"), document);
    expect(diagnostics[0]).toMatchObject({ code: "semantic-explicit-requirement-unverified", severity: "warning" });
    expect(diagnostics[0].message).toContain("仅换了说法");
  });

  it.each([["返回结果", "下单结果"], ["return result", "measurement result"]])(
    "uses a typed return plus its visible payload for %s without case-specific aliases", (requirement, label) => {
      const document = createDiagramDocument({ kind: "sequence" });
      document.semantic.edges = [{ id: "return", sourceId: "a", targetId: "b", directed: true, kind: "return", label }];
      const requirements = [{ text: requirement, scope: "action" as const, sourceQuote: requirement }];
      expect(evaluateExplicitRequirements(requirements, document)).toEqual([]);
      document.semantic.edges[0].kind = "call";
      expect(evaluateExplicitRequirements(requirements, document)).toHaveLength(1);
      document.semantic.edges[0].kind = "return";
      document.semantic.edges[0].label = "Acknowledged";
      expect(evaluateExplicitRequirements(requirements, document)).toHaveLength(1);
    },
  );
});
