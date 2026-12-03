import { createSemanticId } from "@/lib/diagram/ir/ids";
import { equalDocumentValue } from "@/lib/diagram/ir/equal";
import { parseDiagramDocument } from "@/lib/diagram/ir/schema";
import type { DiagramDocument, DiagramDiagnostic, ProvenanceRecord } from "@/lib/diagram/ir/types";
import { diagramPluginRegistry } from "@/lib/diagram/plugins/registry";
import { buildPlanningContext } from "@/lib/diagram/planning/contextBuilder";
import { analyzeIntentRules } from "@/lib/diagram/planning/intentRules";
import { decideKnowledgeRoute } from "@/lib/diagram/planning/knowledgeRouter";
import { detectModelCapabilities, type ModelCapabilities } from "@/lib/diagram/planning/modelCapabilities";
import { evaluateExplicitRequirements, extractExplicitRequirements } from "@/lib/diagram/planning/explicitRequirements";
import { validateModuleStructure } from "@/lib/diagram/planning/moduleStructure";
import { repairDisposition, repairInstructions, resolvePlanningRepairBudget, type PlanningRepairBudget } from "@/lib/diagram/planning/repairPolicy";
import {
  DiagramPlanParseError,
  parseDiagramPlan,
  planningSourcesToProvenance,
  planToDiagramDocument,
} from "@/lib/diagram/planning/parsePlan";
import type { DiagramPlan } from "@/lib/diagram/planning/planSchema";
import type { DiagramPlanRequest, IntentAnalysis, KnowledgeRouteDecision } from "@/lib/diagram/planning/types";
import { callLLMText, LLMServiceError, type LLMMessage, type LLMResponseFormat, type LLMTextResult } from "./aiService";
import { DIAGRAM_PLAN_JSON_SCHEMA, getDiagramPlanPrompt } from "./prompts/diagramPlan";
import type { LLMRuntimeConfig } from "./requestModelConfig";
import { outputTokenBudget } from "./outputTokenBudget";

const REPAIRABLE_SEMANTIC_CODES = new Set([
  "semantic-disconnected-components",
  "semantic-detached-module",
  "semantic-generic-output-label",
  "semantic-read-result-unverified",
  "semantic-invalid-relation-evidence",
  "semantic-invalid-relation-role",
  "semantic-conflicting-relation-role",
  "semantic-relation-direction-unverified",
  "semantic-relation-role-unverified",
  "semantic-explicit-requirement-unverified",
  "semantic-placeholder-label",
  "semantic-empty-container",
  "semantic-duplicate-relation",
  "flowchart-incomplete-branch",
  "flowchart-unreachable-branch",
  "flowchart-no-exit-path",
  "swimlane-missing-lanes",
  "swimlane-unassigned-node",
  "data-flow-undirected",
  "data-pipeline-undirected",
  "data-pipeline-cycle",
  "class-invalid-relation",
  "class-inheritance-cycle",
  "class-invalid-member",
  "class-duplicate-member",
  "class-invalid-kind",
  "class-invalid-hierarchy-endpoint",
  "class-hierarchy-direction",
  "class-hierarchy-kind-mismatch",
  "er-missing-fields",
  "er-missing-cardinality",
  "er-invalid-relation",
  "er-invalid-cardinality",
  "er-duplicate-field",
  "sequence-missing-participants",
  "sequence-invalid-message",
  "sequence-invalid-order",
  "sequence-unmatched-return",
  "state-invalid-initial",
  "state-missing-final",
  "state-invalid-terminal-flow",
  "state-incomplete-choice",
  "state-unreachable",
  "activity-invalid-initial",
  "activity-missing-final",
  "activity-incomplete-decision",
  "activity-incomplete-merge",
  "activity-incomplete-parallel",
  "mindmap-invalid-root",
  "mindmap-multiple-parents",
  "mindmap-cycle",
  "mindmap-invalid-edge-count",
  "organization-invalid-root",
  "organization-multiple-parents",
  "organization-cycle",
  "organization-invalid-edge-count",
  "network-invalid-device",
  "network-invalid-link",
  "bpmn-missing-start",
  "bpmn-missing-end",
  "bpmn-invalid-node",
  "bpmn-unassigned-node",
  "bpmn-incomplete-gateway",
]);

export type DiagramPlanStageEvent =
  | { type: "model-output"; data: { attempt: number; content: string; finishReason?: string | null } }
  | { type: "intent"; data: IntentAnalysis }
  | { type: "knowledge"; data: KnowledgeRouteDecision }
  | { type: "model-start"; data: { attempt: number; maxAttempts: number } }
  | { type: "model-end"; data: { attempt: number; elapsedMs: number; completed: boolean } }
  | { type: "plan"; data: { plan: DiagramPlan; document: DiagramDocument } }
  | { type: "diagnostics"; data: DiagramDiagnostic[] };

export interface DiagramPlanningResult {
  document: DiagramDocument;
  intent: IntentAnalysis;
  knowledge: KnowledgeRouteDecision;
  capabilities: ModelCapabilities;
  attempts: number;
  timing: { planningMs: number; modelMs: number };
  repair: {
    budget: PlanningRepairBudget;
    stopReason: "no-repair-needed" | "resolved" | "budget-exhausted" | "unchanged-plan" | "context-budget";
    unresolved: { code: string; disposition: "structural-repair" | "semantic-review"; elementIds?: string[] }[];
  };
}

type ModelCaller = (
  messages: LLMMessage[],
  config: LLMRuntimeConfig,
  options: Parameters<typeof callLLMText>[2],
) => Promise<LLMTextResult>;

interface PlanDiagramOptions {
  repairBudget?: Partial<PlanningRepairBudget>;
  signal?: AbortSignal;
  onStage?: (event: DiagramPlanStageEvent) => void;
  callModel?: ModelCaller;
  now?: string;
}

export class DiagramPlanningError extends Error {
  constructor(message: string, readonly details: string[] = []) {
    super(message);
    this.name = "DiagramPlanningError";
  }
}

export async function planDiagram(
  request: DiagramPlanRequest,
  config: LLMRuntimeConfig,
  options: PlanDiagramOptions = {},
): Promise<DiagramPlanningResult> {
  const planningStarted = Date.now();
  let modelMs = 0;
  const budget = resolvePlanningRepairBudget(options.repairBudget);
  const intent = analyzeIntentRules(request.prompt, {
    kind: request.preferredKind,
    direction: request.direction,
    detailLevel: request.detailLevel ?? (request.projection === "excalidraw" ? "overview" : undefined),
  });
  options.onStage?.({ type: "intent", data: intent });

  const sources = request.sources || [];
  const knowledge = decideKnowledgeRoute(request.prompt, intent, sources);
  options.onStage?.({ type: "knowledge", data: knowledge });

  const context = buildPlanningContext(request.prompt, sources);
  const maxOutputTokens = outputTokenBudget({ modelId: config.modelId, ceiling: config.maxTokens,
    inputChars: context.length, task: "diagram-plan" });
  const capabilities = detectModelCapabilities(config.baseUrl, config.modelId);
  const systemPrompt = getDiagramPlanPrompt(intent, sources.some(source => source.type === "file" || source.type === "link"), request.projection === "excalidraw");
  const explicitRequirements = extractExplicitRequirements(request.prompt, intent.kind);
  const callModel = options.callModel || callLLMText;
  const responseFormat = createResponseFormat(capabilities);
  let lastError: DiagramPlanParseError | undefined;
  let structuredOutputRejected = false;
  let previousPlan: DiagramPlan | undefined;

  for (let attempt = 1; attempt <= budget.maxAttempts; attempt += 1) {
    const messages = buildMessages(systemPrompt, context, budget, lastError, previousPlan);
    let response: LLMTextResult;
    const modelStarted = Date.now();
    let completed = false;
    options.onStage?.({ type: "model-start", data: { attempt, maxAttempts: budget.maxAttempts } });
    try {
      response = await callModel(messages, config, {
        signal: options.signal,
        maxTokens: maxOutputTokens,
        temperature: 0.1,
        timeout: budget.modelTimeoutMs,
        transportAttempts: 1,
        responseFormat: attempt === 1
          ? responseFormat
          : structuredOutputRejected ? undefined : fallbackResponseFormat(capabilities),
      });
      completed = true;
    } catch (error) {
      if (isAbortError(error)) throw error;
      if (attempt === 1 && canFallbackFromStructuredOutput(error, capabilities)) {
        structuredOutputRejected = true;
        lastError = new DiagramPlanParseError("当前模型拒绝结构化输出参数，请改用纯 JSON");
        continue;
      }
      throw error;
    } finally {
      const elapsedMs = Date.now() - modelStarted;
      modelMs += elapsedMs;
      options.onStage?.({ type: "model-end", data: { attempt, elapsedMs, completed } });
    }

    options.onStage?.({ type: "model-output", data: { attempt, content: response.content, finishReason: response.finishReason } });
    if (response.finishReason === "length") {
      lastError = new DiagramPlanParseError(
        "模型输出达到 token 上限，绘图计划可能不完整",
        [`当前输出上限 ${maxOutputTokens} token。请输出紧凑 JSON，不要缩进或无关说明；精简非必要 description 和 assumptions，但保留必要节点、关系和用户明确要求。`],
      );
      continue;
    }

    try {
      const plan = parseDiagramPlan(response.content);
      requireCanvasDesign(plan, request, intent);
      const document = buildDocument(plan, intent, request, config.modelId, knowledge, options.now);
      document.diagnostics.push(...evaluateExplicitRequirements(explicitRequirements, document));
      document.diagnostics.push(...validateModuleStructure(document.semantic, document.kind));
      const repairable = document.diagnostics.filter((item) => REPAIRABLE_SEMANTIC_CODES.has(item.code)
        && !(request.projection === "excalidraw" && ["semantic-disconnected-components", "semantic-detached-module"].includes(item.code)));
      const unchanged = previousPlan !== undefined && equalDocumentValue(plan, previousPlan);
      const exceedsContext = JSON.stringify(plan).length > budget.maxPlanContextChars;
      if (attempt < budget.maxAttempts && repairable.length > 0 && !unchanged && !exceedsContext) {
        previousPlan = plan;
        lastError = new DiagramPlanParseError(
          "绘图计划存在可修复的通用语义结构问题",
          repairInstructions(repairable, budget),
        );
        continue;
      }
      options.onStage?.({ type: "plan", data: { plan, document } });
      options.onStage?.({ type: "diagnostics", data: document.diagnostics });
      return { document, intent, knowledge, capabilities, attempts: attempt,
        timing: { planningMs: Date.now() - planningStarted, modelMs }, repair: {
        budget, stopReason: repairable.length ? unchanged ? "unchanged-plan" : exceedsContext ? "context-budget" : "budget-exhausted"
          : attempt > 1 ? "resolved" : "no-repair-needed",
        unresolved: repairable.map((item) => ({ code: item.code, disposition: repairDisposition(item), elementIds: item.elementIds })),
      } };
    } catch (error) {
      if (!(error instanceof DiagramPlanParseError)) throw error;
      lastError = error;
    }
  }

  throw new DiagramPlanningError(
    "AI 返回的绘图计划不符合结构约束，未生成任何图表",
    lastError?.details.length ? lastError.details : [lastError?.message || "未知校验错误"],
  );
}

/** A multi-region drawing needs an actual model design, not an implicit layout fallback. */
function requireCanvasDesign(plan: DiagramPlan, request: DiagramPlanRequest, intent: IntentAnalysis): void {
  const kind = intent.userSelectedKind ? intent.kind : plan.kind;
  if (request.projection !== "excalidraw" || !["architecture", "flowchart", "data-flow", "data-pipeline"].includes(kind)) return;
  const regions = plan.containers.filter(container => !container.parentId);
  if (regions.length < 2) return;
  const designed = new Set(plan.moduleLayout?.regions.filter(region => region.layout).map(region => region.sourceId));
  const missing = regions.filter(region => !designed.has(region.id));
  const positioned = new Set(plan.moduleLayout?.regions.filter(region => region.placement).map(region => region.sourceId));
  const freeCanvas = plan.composition?.family === "hub-spoke" || (plan.canvas && plan.canvas.layout !== "modules");
  const independent = freeCanvas ? [] : plan.nodes.filter(node => !node.parentId && !positioned.has(node.id));
  if (missing.length || independent.length) throw new DiagramPlanParseError("多区域图缺少明确构图设计", [
    `必须输出 moduleLayout。缺少内部 layout=grid|flow|list 的顶层容器: ${missing.map(region => region.id).join(", ") || "无"}。缺少 placement 的独立组件: ${independent.map(node => node.id).join(", ") || "无"}。区域明确局部方向；独立组件仅给 sourceId、direction、placement={relativeTo:同级节点或容器id,side:above|below|left|right}，不加 layout/wrapAfter，不改语义归属。保留内容与关系，不添加坐标，不让程序猜测整体设计。`,
  ]);
}

function buildMessages(systemPrompt: string, context: string, budget: PlanningRepairBudget, error?: DiagramPlanParseError, previousPlan?: DiagramPlan): LLMMessage[] {
  if (!error) return [{ role: "system", content: systemPrompt }, { role: "user", content: context }];
  const details = error.details.slice(0, budget.maxDiagnosticItems).join("\n").slice(0, budget.maxDiagnosticChars);
  const previous: LLMMessage[] = previousPlan ? [
    { role: "user", content: context },
    { role: "assistant", content: JSON.stringify(previousPlan) },
  ] : [];
  return [
    { role: "system", content: systemPrompt },
    ...previous,
    {
      role: "user",
      content: `${previousPlan ? "" : context}\n\n<repair_request>\n上一次输出未通过校验：${error.message}\n${details}\n${previousPlan ? "请基于上一份有效计划修复，保留无关对象、关系、稳定 ID 和原始意图，输出完整 JSON，不要解释。semantic-review 是待核对问题：同义表达不能直接视为缺失；有依据时在原对象上补充可见表达，不能重复创建节点、删除必要内容或编造关系。证据不足时保留原表达与不确定性。" : "请重新输出完整 JSON，不要解释；若上次因长度截断，使用紧凑 JSON 并保留必要结构，不要仅续写残缺字符串。"}\n</repair_request>`,
    },
  ];
}

function buildDocument(
  plan: DiagramPlan,
  intent: IntentAnalysis,
  request: DiagramPlanRequest,
  modelId: string,
  knowledge: KnowledgeRouteDecision,
  now = new Date().toISOString(),
): DiagramDocument {
  const provenance = planningSourcesToProvenance(request.sources || [], now);
  provenance.push(modelProvenance(modelId, now));
  const document = planToDiagramDocument(plan, intent, provenance, now);
  const plugin = diagramPluginRegistry.get(document.kind);
  document.semantic = plugin.normalize(document.semantic);
  document.supportLevel = plugin.kind === document.kind ? plugin.supportLevel : "experimental";
  document.diagnostics.push(...plugin.validate(document.semantic));
  if (knowledge.searchRequired && !request.sources?.some((source) => source.type === "search")) {
    document.diagnostics.push({
      code: "search-provider-unavailable",
      severity: "warning",
      message: "该请求包含时效性或低置信度信息，但当前没有搜索事实卡；图表仅基于现有上下文生成。",
    });
  }
  return parseDiagramDocument(document);
}

function modelProvenance(modelId: string, now: string): ProvenanceRecord {
  return { id: createSemanticId("source"), type: "model", name: modelId, accessedAt: now };
}

function createResponseFormat(capabilities: ModelCapabilities): LLMResponseFormat | undefined {
  if (capabilities.structuredOutput === "json-schema") {
    return {
      type: "json_schema",
      json_schema: {
        name: "autoflow_diagram_plan",
        strict: false,
        schema: DIAGRAM_PLAN_JSON_SCHEMA as unknown as Record<string, unknown>,
      },
    };
  }
  if (capabilities.structuredOutput === "json-object") return { type: "json_object" };
  return undefined;
}

function fallbackResponseFormat(capabilities: ModelCapabilities): LLMResponseFormat | undefined {
  return capabilities.structuredOutput === "prompt-only" ? undefined : { type: "json_object" };
}

function canFallbackFromStructuredOutput(error: unknown, capabilities: ModelCapabilities): boolean {
  return capabilities.structuredOutput !== "prompt-only" &&
    error instanceof LLMServiceError && (error.status === 400 || error.status === 422);
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
