import type { DiagramDiagnostic, DiagramSemanticModel, SemanticEdge } from "../../ir/types";
import { evaluateSemanticQuality, normalizeSemanticModel } from "../../planning/semanticQuality";
import { genericSemanticSchema } from "../generic";
import { buildDirectedLayoutGraph } from "../layoutHints";
import { diagnostic } from "../shared";
import type { DiagramKindPlugin } from "../types";

const STATE_KINDS = /^(?:state|initial|final|choice|fork|join|history)$/i;

export const stateDiagramPlugin: DiagramKindPlugin = {
  kind: "state",
  supportLevel: "experimental",
  semanticSchema: genericSemanticSchema,
  normalize(input) {
    const parsed = genericSemanticSchema.safeParse(input);
    if (!parsed.success) return { nodes: [], containers: [], edges: [] };
    const model = normalizeSemanticModel(parsed.data);
    return {
      ...model,
      nodes: model.nodes.map((node) => ({ ...node, kind: normalizeStateKind(node.kind) })),
      edges: model.edges.map((edge) => ({
        ...edge,
        kind: "transition",
        directed: true,
        label: edge.label || transitionLabel(edge.data),
      })),
    };
  },
  validate(model) {
    return [...evaluateSemanticQuality(model), ...validateStateStructure(model)];
  },
  buildLayoutGraph(model) {
    return buildDirectedLayoutGraph(model, { horizontalGap: 100, verticalGap: 110 });
  },
};

function validateStateStructure(model: DiagramSemanticModel): DiagramDiagnostic[] {
  const diagnostics: DiagramDiagnostic[] = [];
  const initial = model.nodes.filter((node) => node.kind === "initial");
  const finals = model.nodes.filter((node) => node.kind === "final");
  if (initial.length !== 1) diagnostics.push(diagnostic(
    "state-invalid-initial",
    "warning",
    "状态图应有且仅有一个初始状态",
    initial.map((node) => node.id),
  ));
  if (model.nodes.length > 1 && finals.length === 0) diagnostics.push(diagnostic("state-missing-final", "warning", "状态图缺少终止状态"));
  const incoming = degree(model.edges, "targetId");
  const outgoing = degree(model.edges, "sourceId");
  const invalidTerminals = [
    ...initial.filter((node) => (incoming.get(node.id) || 0) > 0),
    ...finals.filter((node) => (outgoing.get(node.id) || 0) > 0),
  ].map((node) => node.id);
  if (invalidTerminals.length) diagnostics.push(diagnostic(
    "state-invalid-terminal-flow",
    "warning",
    "初始状态不能有入边，终止状态不能有出边",
    invalidTerminals,
  ));
  const incompleteChoices = model.nodes.filter((node) =>
    node.kind === "choice" && (outgoing.get(node.id) || 0) < 2).map((node) => node.id);
  if (incompleteChoices.length) diagnostics.push(diagnostic(
    "state-incomplete-choice",
    "warning",
    "选择节点至少需要两个带条件的出口",
    incompleteChoices,
  ));
  const unreachable = unreachableNodes(model, initial[0]?.id);
  if (unreachable.length) diagnostics.push(diagnostic("state-unreachable", "warning", "存在从初始状态不可达的状态", unreachable));
  return diagnostics;
}

function normalizeStateKind(kind: string): string {
  const normalized = kind.trim().toLowerCase().replace(/[ _]+/g, "-");
  if (/^(?:start|initial-state)$/.test(normalized)) return "initial";
  if (/^(?:end|final-state|terminal)$/.test(normalized)) return "final";
  return STATE_KINDS.test(normalized) ? normalized : "state";
}

function transitionLabel(data: Record<string, unknown> | undefined): string | undefined {
  if (!data) return undefined;
  const event = data.event ? String(data.event) : "";
  const guard = data.guard ? `[${String(data.guard)}]` : "";
  const action = data.action ? `/ ${String(data.action)}` : "";
  return [event, guard, action].filter(Boolean).join(" ") || undefined;
}

function degree(edges: SemanticEdge[], endpoint: "sourceId" | "targetId"): Map<string, number> {
  const result = new Map<string, number>();
  for (const edge of edges) result.set(edge[endpoint], (result.get(edge[endpoint]) || 0) + 1);
  return result;
}

function unreachableNodes(model: DiagramSemanticModel, initialId: string | undefined): string[] {
  if (!initialId) return [];
  const next = new Map<string, string[]>();
  for (const edge of model.edges) next.set(edge.sourceId, [...(next.get(edge.sourceId) || []), edge.targetId]);
  const reached = new Set<string>();
  const queue = [initialId];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const id = queue[cursor];
    if (reached.has(id)) continue;
    reached.add(id);
    queue.push(...(next.get(id) || []));
  }
  return model.nodes.filter((node) => !reached.has(node.id)).map((node) => node.id);
}
