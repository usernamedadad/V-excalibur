import { createStructuralPlugin, diagnostic } from "../shared";
import { buildDirectedLayoutGraph } from "../layoutHints";
import { resolveRelationRole } from "../../planning/relationRoles";
import { validateFlowReachability } from "../../planning/flowReachability";

export const flowchartPlugin = createStructuralPlugin("flowchart", (model) => {
  const outgoing = new Map(model.nodes.map((node) => [node.id, new Set<string>()]));
  const incoming = new Map(model.nodes.map((node) => [node.id, 0]));
  for (const edge of model.edges) {
    if (!edge.directed || resolveRelationRole(edge, "flowchart").role !== "control"
      || !outgoing.has(edge.sourceId) || !incoming.has(edge.targetId)) continue;
    outgoing.get(edge.sourceId)?.add(JSON.stringify([edge.targetId, edge.label || ""]));
    if (incoming.has(edge.targetId)) incoming.set(edge.targetId, incoming.get(edge.targetId)! + 1);
  }
  const diagnostics = model.nodes
    .filter((node) => /decision|gateway|condition|判断|决策|条件/i.test(node.kind) && outgoing.get(node.id)!.size < 2)
    .map((node) => diagnostic("flowchart-incomplete-branch", "warning", "判断节点需要至少两个可区分的出口", [node.id]));
  if (model.nodes.length > 1 && ![...incoming.values()].some((count) => count === 0)) {
    diagnostics.push(diagnostic("flowchart-no-entry", "warning", "流程没有可识别的入口节点"));
  }
  if (model.nodes.length > 1 && ![...outgoing.values()].some((targets) => targets.size === 0)) {
    diagnostics.push(diagnostic("flowchart-no-exit", "warning", "流程没有可识别的结束节点"));
  }
  return [...diagnostics, ...validateFlowReachability(model)];
}, (model) => buildDirectedLayoutGraph(model));
