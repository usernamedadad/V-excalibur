import { describe, expect, it } from "vitest";
import type { IntentAnalysis } from "@/lib/diagram/planning/types";
import { DIAGRAM_PLAN_JSON_SCHEMA, getDiagramPlanPrompt } from "./diagramPlan";

describe("getDiagramPlanPrompt professional contracts", () => {
  it("preserves relative composition without requesting absolute geometry or forcing it on every task", () => {
    const prompt = getDiagramPlanPrompt({ ...intent("mindmap"), composition: { family: "hub-spoke", source: "user" } });
    expect(prompt).toContain("不能因默认TD/LR方向改成普通顶部树形");
    expect(prompt).toContain("没有这种要求或组织不适用时省略composition");
    expect(prompt).toContain("严禁输出 x、y、width、height、points");
    expect(DIAGRAM_PLAN_JSON_SCHEMA.required).not.toContain("composition");
    expect(DIAGRAM_PLAN_JSON_SCHEMA.properties.composition.required).toContain("anchorId");
  });
  it("defines roadmap tracks by workstream, not by node role or a fixed business template", () => {
    const prompt = getDiagramPlanPrompt(intent("roadmap"));
    expect(prompt).toContain("跨阶段延续的工作方向");
    expect(prompt).toContain("不要仅因 goal/task/milestone 不同");
    expect(prompt).toContain("不强行合并用户明确指定的工作轨道");
    expect(prompt).toContain("没有可靠跨阶段工作方向时省略 data.track");
    expect(prompt).toContain("不能为了填满网格编造任务");
    expect(getDiagramPlanPrompt(intent("architecture"))).not.toContain("当前路线图语义契约");
  });
  it("gives source organization priority only when original user materials exist", () => {
    const sourced = getDiagramPlanPrompt(intent("flowchart"), true);
    expect(sourced).toContain("这是资料转图，不是从零设计系统");
    expect(sourced).toContain("优先 mindmap");
    expect(sourced).toContain("parentId 只允许引用 containers");
    expect(sourced).toContain("明确要求设计、扩展时仍使用通用知识");
    expect(getDiagramPlanPrompt(intent("flowchart"))).not.toContain("本次包含用户原始资料");
  });
  it("preserves source organization without removing domain-general design ability", () => {
    const prompt = getDiagramPlanPrompt(intent("flowchart"));
    expect(prompt).toContain("分类、要点、对应关系不等于执行流程");
    expect(prompt).toContain("没有时序证据的对应关系不得标为 control");
    expect(prompt).toContain("自由主题生成仍按目标补齐必要对象和关系");
  });
  it("distinguishes runtime relations from deployment without prescribing a domain topology", () => {
    const prompt = getDiagramPlanPrompt(intent("architecture"));
    expect(prompt).toContain("edge.data.relationRole");
    expect(prompt).toContain("请求某份数据不等于已表达数据返回");
    expect(prompt).toContain("不能用部署或依赖关系代替");
    expect(getDiagramPlanPrompt(intent("class"))).not.toContain("当前关系角色契约");
  });
  it("adds the class member contract only for class diagrams", () => {
    const classPrompt = getDiagramPlanPrompt(intent("class"));
    const flowPrompt = getDiagramPlanPrompt(intent("flowchart"));

    expect(classPrompt).toContain("data.methods");
    expect(classPrompt).toContain("sourceId 是子类或实现类");
    expect(flowPrompt).not.toContain("当前类图数据契约");
  });

  it("requires structured fields and two-ended cardinality for ER diagrams", () => {
    const prompt = getDiagramPlanPrompt(intent("er"));

    expect(prompt).toContain("data.fields 是字段对象数组");
    expect(prompt).toContain("sourceCardinality 与 targetCardinality");
    expect(prompt).toContain("directed=false");
  });

  it("requires an ordered message timeline for sequence diagrams", () => {
    const prompt = getDiagramPlanPrompt(intent("sequence"));

    expect(prompt).toContain("参与者从左到右的顺序");
    expect(prompt).toContain("data.order 必须是唯一递增数字");
    expect(prompt).toContain("return 的 sourceId 与 targetId");
    expect(prompt).toContain("每项必须在合适的可见节点或关系标签中表达");
    expect(prompt).toContain("内部隐含执行");
  });

  it("keeps state transitions and activity branching semantically distinct", () => {
    const state = getDiagramPlanPrompt(intent("state"));
    const activity = getDiagramPlanPrompt(intent("activity"));

    expect(state).toContain("event、guard、action");
    expect(state).toContain("允许合法的状态循环");
    expect(activity).toContain("decision 至少有两个出口");
    expect(activity).toContain("fork 至少有两个出口");
  });

  it("defines domain-neutral contracts for trees, networks and basic BPMN", () => {
    expect(getDiagramPlanPrompt(intent("mindmap"))).toContain("只能有一个根节点");
    expect(getDiagramPlanPrompt(intent("organization"))).toContain("父子关系使用");
    expect(getDiagramPlanPrompt(intent("network"))).toContain("不得臆造 IP、端口、云厂商");
    expect(getDiagramPlanPrompt(intent("bpmn"))).toContain("不声称输出完整 BPMN 2.0 XML");
  });

  it("requires lifecycle completeness without installing a domain template", () => {
    const prompt = getDiagramPlanPrompt(intent("architecture"));

    expect(prompt).toContain("通用生命周期完整性检查");
    expect(prompt).toContain("上游准备、持久化和在线消费链路");
    expect(prompt).toContain("禁止机械套模板");
    expect(prompt).toContain("两条链路必须通过共享资产或明确关系连接");
    expect(prompt).toContain("主要读路径是否存在高频或重复读取");
    expect(prompt).toContain("不能为了凑模块数量机械添加");
    expect(prompt).toContain("data 若存在，必须是 JSON 对象");
    expect(prompt).not.toContain("RAG 数据契约");
  });

  it("preserves the user language and keeps relation labels compact", () => {
    const prompt = getDiagramPlanPrompt(intent("architecture"));

    expect(prompt).toContain("保持用户请求所使用的主要语言");
    expect(prompt).toContain("中文建议 2–8 个字");
    expect(prompt).toContain("英文建议 1–4 个词");
    expect(prompt).toContain("来源、证据或引用链路");
    expect(prompt).toContain("权益、订阅、配额、计费或用量控制");
    expect(prompt).toContain("不适用时必须省略");
  });
});

function intent(kind: IntentAnalysis["kind"]): IntentAnalysis {
  return {
    kind,
    direction: "TD",
    detailLevel: "standard",
    confidence: 1,
    userSelectedKind: true,
    reasons: [],
  };
}
