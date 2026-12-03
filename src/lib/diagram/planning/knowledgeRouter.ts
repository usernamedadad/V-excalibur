import type { IntentAnalysis, KnowledgeRouteDecision, PlanningSource } from "./types";

const CURRENT_INFORMATION = /(?:最新|当前版本|截至|今天|今年|latest|current version|as of|20\d{2})/i;
const UNCERTAINTY = /(?:不确定|查一下|搜索|调研|陌生|unknown|look up|research|search)/i;
const AUTHORITATIVE_FACTS = /(?:官方|规范|标准|法规|合规|准确版本|原文|出处|official|specification|standard|regulation|compliance|exact version|source citation)/i;

export function decideKnowledgeRoute(
  prompt: string,
  intent: IntentAnalysis,
  sources: PlanningSource[] = [],
): KnowledgeRouteDecision {
  const reasons: string[] = [];
  const timeSensitive = CURRENT_INFORMATION.test(prompt);
  const explicitlyNeedsResearch = UNCERTAINTY.test(prompt);
  const hasUserSources = sources.some((source) => source.type === "file" || source.type === "link");
  const authoritativeFacts = AUTHORITATIVE_FACTS.test(prompt);
  const searchRequired = timeSensitive || explicitlyNeedsResearch || (authoritativeFacts && !hasUserSources);

  if (hasUserSources) reasons.push("优先使用用户提供的上下文");
  if (!hasUserSources) reasons.push("优先使用模型已有的通用知识完成语义推理");
  if (intent.confidence < 0.6) reasons.push("图表类型置信度较低，由语义规划器结合内容结构确定");
  if (timeSensitive) reasons.push("内容具有时效性，需要外部事实");
  if (explicitlyNeedsResearch) reasons.push("用户明确要求检索或调研");
  if (authoritativeFacts && !hasUserSources) reasons.push("请求要求权威或精确事实，需要来源支持");

  return {
    useModelKnowledge: true,
    useDomainKnowledge: true,
    searchRequired,
    reasons,
  };
}
