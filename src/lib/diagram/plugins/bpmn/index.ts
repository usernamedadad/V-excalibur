import type { DiagramDiagnostic, DiagramSemanticModel } from "../../ir/types";
import { evaluateSemanticQuality, normalizeSemanticModel } from "../../planning/semanticQuality";
import { genericSemanticSchema } from "../generic";
import { buildDirectedLayoutGraph } from "../layoutHints";
import { diagnostic } from "../shared";
import type { DiagramKindPlugin } from "../types";

const NODE_KINDS = /^(?:start-event|end-event|intermediate-event|task|user-task|service-task|gateway|exclusive-gateway|parallel-gateway)$/i;

export const bpmnPlugin: DiagramKindPlugin = {
  kind: "bpmn",
  supportLevel: "experimental",
  semanticSchema: genericSemanticSchema,
  normalize(input) {
    const parsed = genericSemanticSchema.safeParse(input);
    if (!parsed.success) return { nodes: [], containers: [], edges: [] };
    const model = normalizeSemanticModel(parsed.data);
    return {
      ...model,
      containers: model.containers.map((container) => ({ ...container, kind: /lane/i.test(container.kind) ? "lane" : "pool" })),
      nodes: model.nodes.map((node) => ({ ...node, kind: normalizeNodeKind(node.kind) })),
      edges: model.edges.map((edge) => ({ ...edge, kind: normalizeFlowKind(edge.kind), directed: true })),
    };
  },
  validate(model) {
    return [...evaluateSemanticQuality(model), ...validateBpmn(model)];
  },
  buildLayoutGraph(model) {
    return buildDirectedLayoutGraph(model, { lanes: true, horizontalGap: 110, verticalGap: 90 });
  },
};

function validateBpmn(model: DiagramSemanticModel): DiagramDiagnostic[] {
  const diagnostics: DiagramDiagnostic[] = [];
  const starts = model.nodes.filter((node) => node.kind === "start-event");
  const ends = model.nodes.filter((node) => node.kind === "end-event");
  if (starts.length === 0) diagnostics.push(diagnostic("bpmn-missing-start", "warning", "BPMN 流程缺少开始事件"));
  if (ends.length === 0) diagnostics.push(diagnostic("bpmn-missing-end", "warning", "BPMN 流程缺少结束事件"));
  const invalidNodes = model.nodes.filter((node) => !NODE_KINDS.test(node.kind)).map((node) => node.id);
  if (invalidNodes.length) diagnostics.push(diagnostic("bpmn-invalid-node", "warning", "存在首版尚不支持的 BPMN 元素", invalidNodes));
  const laneIds = new Set(model.containers.filter((container) => container.kind === "lane").map((container) => container.id));
  const unassigned = model.nodes.filter((node) => laneIds.size > 0 && !node.parentId).map((node) => node.id);
  if (unassigned.length) diagnostics.push(diagnostic("bpmn-unassigned-node", "warning", "存在未分配到泳道的 BPMN 节点", unassigned));
  const outgoing = new Map<string, number>();
  for (const edge of model.edges) outgoing.set(edge.sourceId, (outgoing.get(edge.sourceId) || 0) + 1);
  const incompleteGateways = model.nodes.filter((node) =>
    /gateway/.test(node.kind) && (outgoing.get(node.id) || 0) < 2).map((node) => node.id);
  if (incompleteGateways.length) diagnostics.push(diagnostic("bpmn-incomplete-gateway", "warning", "BPMN 网关至少需要两个出口", incompleteGateways));
  return diagnostics;
}

function normalizeNodeKind(kind: string): string {
  const normalized = kind.trim().toLowerCase().replace(/[ _]+/g, "-");
  if (/^(?:start|initial|start-event)$/.test(normalized)) return "start-event";
  if (/^(?:end|final|end-event)$/.test(normalized)) return "end-event";
  if (/^(?:decision|exclusive|xor-gateway)$/.test(normalized)) return "exclusive-gateway";
  if (/^(?:parallel|and-gateway)$/.test(normalized)) return "parallel-gateway";
  if (/^(?:action|activity|process)$/.test(normalized)) return "task";
  return NODE_KINDS.test(normalized) ? normalized : "task";
}

function normalizeFlowKind(kind: string): string {
  return /message/i.test(kind) ? "message-flow" : "sequence-flow";
}
