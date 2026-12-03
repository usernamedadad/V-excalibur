import type { DiagramDiagnostic, DiagramSemanticModel, SemanticEdge } from "../../ir/types";
import { evaluateSemanticQuality, normalizeSemanticModel } from "../../planning/semanticQuality";
import { genericSemanticSchema } from "../generic";
import { buildDirectedLayoutGraph } from "../layoutHints";
import { diagnostic } from "../shared";
import type { DiagramKindPlugin } from "../types";

const ACTIVITY_KINDS = /^(?:action|activity|initial|final|decision|merge|fork|join|object)$/i;

export const activityDiagramPlugin: DiagramKindPlugin = {
  kind: "activity",
  supportLevel: "experimental",
  semanticSchema: genericSemanticSchema,
  normalize(input) {
    const parsed = genericSemanticSchema.safeParse(input);
    if (!parsed.success) return { nodes: [], containers: [], edges: [] };
    const model = normalizeSemanticModel(parsed.data);
    return {
      ...model,
      nodes: model.nodes.map((node) => ({ ...node, kind: normalizeActivityKind(node.kind) })),
      edges: model.edges.map((edge) => ({ ...edge, kind: "control-flow", directed: true })),
    };
  },
  validate(model) {
    return [...evaluateSemanticQuality(model), ...validateActivityStructure(model)];
  },
  buildLayoutGraph(model) {
    return buildDirectedLayoutGraph(model, { horizontalGap: 100, verticalGap: 110 });
  },
};

function validateActivityStructure(model: DiagramSemanticModel): DiagramDiagnostic[] {
  const diagnostics: DiagramDiagnostic[] = [];
  const initial = model.nodes.filter((node) => node.kind === "initial");
  const finals = model.nodes.filter((node) => node.kind === "final");
  if (initial.length !== 1) diagnostics.push(diagnostic(
    "activity-invalid-initial",
    "warning",
    "活动图应有且仅有一个初始节点",
    initial.map((node) => node.id),
  ));
  if (model.nodes.length > 1 && finals.length === 0) diagnostics.push(diagnostic("activity-missing-final", "warning", "活动图缺少终止节点"));
  const outgoing = degree(model.edges, "sourceId");
  const incoming = degree(model.edges, "targetId");
  const invalidDecision = model.nodes.filter((node) => node.kind === "decision" && (
    (outgoing.get(node.id) || 0) < 2 || outgoingEdges(model.edges, node.id).some((edge) => !edge.label)
  )).map((node) => node.id);
  if (invalidDecision.length) diagnostics.push(diagnostic(
    "activity-incomplete-decision",
    "warning",
    "决策节点至少需要两个带守卫条件的出口",
    invalidDecision,
  ));
  const invalidMerge = model.nodes.filter((node) =>
    node.kind === "merge" && (incoming.get(node.id) || 0) < 2).map((node) => node.id);
  if (invalidMerge.length) diagnostics.push(diagnostic("activity-incomplete-merge", "warning", "合并节点至少需要两个入口", invalidMerge));
  const invalidParallel = model.nodes.filter((node) =>
    node.kind === "fork" && (outgoing.get(node.id) || 0) < 2
      || node.kind === "join" && (incoming.get(node.id) || 0) < 2).map((node) => node.id);
  if (invalidParallel.length) diagnostics.push(diagnostic(
    "activity-incomplete-parallel",
    "warning",
    "并行分叉或汇合节点的分支数量不足",
    invalidParallel,
  ));
  return diagnostics;
}

function normalizeActivityKind(kind: string): string {
  const normalized = kind.trim().toLowerCase().replace(/[ _]+/g, "-");
  if (/^(?:start|initial-node)$/.test(normalized)) return "initial";
  if (/^(?:end|final-node|terminal)$/.test(normalized)) return "final";
  if (/^(?:task|process|step)$/.test(normalized)) return "action";
  if (/^(?:gateway|condition)$/.test(normalized)) return "decision";
  return ACTIVITY_KINDS.test(normalized) ? normalized : "action";
}

function degree(edges: SemanticEdge[], endpoint: "sourceId" | "targetId"): Map<string, number> {
  const result = new Map<string, number>();
  for (const edge of edges) result.set(edge[endpoint], (result.get(edge[endpoint]) || 0) + 1);
  return result;
}

function outgoingEdges(edges: SemanticEdge[], nodeId: string): SemanticEdge[] {
  return edges.filter((edge) => edge.sourceId === nodeId);
}
