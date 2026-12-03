import type { DiagramKind } from "../ir/types";
import { intentAnalysisSchema } from "./intentSchema";
import type { IntentAnalysis } from "./types";
import { explicitCompositionIntent } from "../composition/intent";

const EXPLICIT_KIND_RULES: [DiagramKind, RegExp][] = [
  ["roadmap", /(?:路线图|路線圖|\broad\s*map\b)/i],
  ["sequence", /(?:时序图|序列图|sequence\s*diagram)/i],
  ["class", /(?:类图|class\s*diagram)/i],
  ["er", /(?:ER\s*图|实体关系图|entity.?relationship)/i],
  ["state", /(?:状态图|state\s*diagram)/i],
  ["activity", /(?:活动图|activity\s*diagram)/i],
  ["mindmap", /(?:思维导图|脑图|mind\s*map)/i],
  ["organization", /(?:组织架构图|组织结构图|org(?:anization)?\s*chart)/i],
  ["network", /(?:网络拓扑图?|network\s*topology)/i],
  ["bpmn", /\bBPMN\b/i],
  ["swimlane", /(?:泳道图|swimlane)/i],
  ["data-pipeline", /(?:数据管线图?|data\s*pipeline)/i],
  ["data-flow", /(?:数据流图|data\s*flow\s*diagram|\bDFD\b)/i],
  ["architecture", /(?:架构图|architecture\s*diagram)/i],
  ["flowchart", /(?:流程图|flow\s*chart|flowchart)/i],
];

const INFERRED_KIND_RULES: [DiagramKind, RegExp][] = [
  ["sequence", /(?:交互时序|调用顺序|请求响应|participant|lifeline)/i],
  ["class", /(?:继承|接口实现|属性和方法|extends|implements)/i],
  ["er", /(?:主键|外键|一对多|多对多|cardinality)/i],
  ["state", /(?:状态转换|有限状态机|state machine)/i],
  ["organization", /(?:汇报关系|部门层级|reporting line)/i],
  ["network", /(?:VPC|子网|防火墙|可用区|subnet|firewall)/i],
  ["swimlane", /(?:跨部门|多个角色|审批人|职责划分)/i],
  ["data-pipeline", /(?:采集|清洗|转换|湖仓|ETL|stream processing)/i],
  ["architecture", /(?:系统组件|系统边界|服务(?:集群|之间|与)|网关|消息队列|数据库|缓存|前端.{0,8}后端|组件关系|平台架构|system components?|service cluster|gateway|message queue)/i],
  ["mindmap", /(?:整理思路|分类梳理|头脑风暴)/i],
];

export function analyzeIntentRules(
  prompt: string,
  overrides: Partial<Pick<IntentAnalysis, "kind" | "direction" | "detailLevel">> = {},
): IntentAnalysis {
  const explicitMatch = EXPLICIT_KIND_RULES.find(([, rule]) => rule.test(prompt));
  const inferredMatch = INFERRED_KIND_RULES.find(([, rule]) => rule.test(prompt));
  const userSelectedKind = Boolean(overrides.kind || explicitMatch);
  const kind = overrides.kind || explicitMatch?.[0] || inferredMatch?.[0] || "flowchart";
  const direction = overrides.direction || inferDirection(prompt, kind);
  const userSelectedDirection = Boolean(overrides.direction
    || /(?:横向|纵向|从[右左上下]到[右左上下]|右至左|左至右|下至上|上至下|(?:right|left|bottom|top).?to.?(?:right|left|bottom|top)|\b(?:RL|BT|LR|TD)\b)/i.test(prompt));
  const detailLevel = inferDetailLevel(prompt) || overrides.detailLevel || "standard";
  const composition = explicitCompositionIntent(prompt);
  const reasons = [
    overrides.kind
      ? "用户在界面中指定图表类型"
      : explicitMatch
        ? "用户在描述中明确指定图表类型"
        : inferredMatch
          ? "根据内容结构推断图表类型"
          : "未发现专用结构，使用通用流程图",
  ];

  return intentAnalysisSchema.parse({
    ...(composition ? { composition } : {}),
    kind,
    direction,
    detailLevel,
    confidence: overrides.kind || explicitMatch ? 1 : inferredMatch ? 0.82 : 0.55,
    userSelectedKind,
    userSelectedDirection,
    reasons,
  });
}

function inferDirection(prompt: string, kind: DiagramKind): IntentAnalysis["direction"] {
  if (/(?:从右到左|右至左|right.?to.?left|\bRL\b)/i.test(prompt)) return "RL";
  if (/(?:从下到上|下至上|bottom.?to.?top|\bBT\b)/i.test(prompt)) return "BT";
  if (/(?:横向|从左到右|左至右|left.?to.?right|\bLR\b)/i.test(prompt)) return "LR";
  if (/(?:纵向|从上到下|上至下|top.?to.?bottom|\bTD\b)/i.test(prompt)) return "TD";
  return ["sequence", "data-pipeline", "mindmap", "roadmap"].includes(kind) ? "LR" : "TD";
}

function inferDetailLevel(prompt: string): IntentAnalysis["detailLevel"] | undefined {
  if (/(?:概览|简洁|精简|overview|high.?level)/i.test(prompt)) return "overview";
  if (/(?:详细|展开|完整|深入|detailed|in.?depth)/i.test(prompt)) return "detailed";
  return undefined;
}
