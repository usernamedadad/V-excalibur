import type { DiagramDiagnostic, DiagramSemanticModel } from "../ir/types";
import { resolveRelationRole } from "./relationRoles";

/** Inspect every control branch, including cycles; no single backbone can represent them all. */
export function evaluateFlowReachability(model: DiagramSemanticModel) {
  const outgoing = new Map(model.nodes.map((node) => [node.id, new Set<string>()]));
  const incoming = new Map(model.nodes.map((node) => [node.id, new Set<string>()]));
  for (const edge of model.edges) {
    if (!edge.directed || resolveRelationRole(edge, "flowchart").role !== "control"
      || !outgoing.has(edge.sourceId) || !incoming.has(edge.targetId)) continue;
    outgoing.get(edge.sourceId)!.add(edge.targetId);
    incoming.get(edge.targetId)!.add(edge.sourceId);
  }
  const explicitStarts = model.nodes.filter((node) => /^(start|entry|initial|开始|入口)$/i.test(node.kind)).map((node) => node.id);
  const explicitEnds = model.nodes.filter((node) => /^(end|exit|final|结束|出口)$/i.test(node.kind)).map((node) => node.id);
  const entries = explicitStarts.length ? explicitStarts : [...incoming].filter(([, edges]) => !edges.size).map(([id]) => id);
  const exits = explicitEnds.length ? explicitEnds : [...outgoing].filter(([, edges]) => !edges.size).map(([id]) => id);
  const reached = traverse(entries, outgoing);
  const terminating = traverse(exits, incoming);
  const unreachable = model.nodes.filter((node) => !reached.has(node.id)).map((node) => node.id);
  const trapped = model.nodes.filter((node) => !terminating.has(node.id)).map((node) => node.id);
  return { entries, exits, unreachable, trapped, applicable: model.nodes.length > 1 };
}

export function validateFlowReachability(model: DiagramSemanticModel): DiagramDiagnostic[] {
  const result = evaluateFlowReachability(model);
  if (!result.applicable) return [];
  return [
    { code: "flowchart-unreachable-branch", elementIds: result.unreachable,
      message: "存在从流程入口不可达的步骤，请检查控制分支；不要为通过检查添加无业务意义的连线。" },
    { code: "flowchart-no-exit-path", elementIds: result.trapped,
      message: "存在无法到达流程出口的步骤或闭环。先核对这些步骤是否已是当前流程范围内的真实终点：若是，将相应终点标记为 end/exit/final，允许多个不同结果的出口；若不是，只补充有业务依据的后续。不得把不同结果强接到现有出口，也不得用连线标签掩盖目标节点含义冲突。若流程本来持续运行，保留并说明该限制，不要编造结束路径。" },
  ].filter((item) => item.elementIds.length).map((item) => ({ ...item, severity: "warning" }));
}

function traverse(starts: string[], links: Map<string, Set<string>>) {
  const seen = new Set(starts);
  const queue = [...starts];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    for (const next of links.get(queue[cursor]) || []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return seen;
}
