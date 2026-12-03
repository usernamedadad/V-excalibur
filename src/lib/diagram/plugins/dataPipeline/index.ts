import type { DiagramSemanticModel } from "../../ir/types";
import { buildDirectedLayoutGraph } from "../layoutHints";
import { createStructuralPlugin, diagnostic } from "../shared";
import { pairedReturnIds } from "../../layout/pairedReturns";

export const dataPipelinePlugin = createStructuralPlugin("data-pipeline", (model) => {
  const undirected = model.edges.filter((edge) => !edge.directed).map((edge) => edge.id);
  const diagnostics = undirected.length
    ? [diagnostic("data-pipeline-undirected", "warning", "数据管线阶段之间必须标明处理方向", undirected)]
    : [];
  if (hasUnmarkedCycle(model)) {
    diagnostics.push(diagnostic("data-pipeline-cycle", "warning", "数据管线存在未标明为反馈或重试的循环"));
  }
  return diagnostics;
}, (model) => buildDirectedLayoutGraph(model));

function hasUnmarkedCycle(model: DiagramSemanticModel): boolean {
  const returns = pairedReturnIds(model.edges);
  const next = new Map(model.nodes.map((node) => [node.id, [] as string[]]));
  for (const edge of model.edges) {
    if (!edge.directed || returns.has(edge.id) || edge.data?.relationRole === "dependency") continue;
    if (/feedback|retry|反馈|重试/i.test(`${edge.kind} ${edge.label || ""}`)) continue;
    next.get(edge.sourceId)?.push(edge.targetId);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): boolean => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    if ((next.get(id) || []).some(visit)) return true;
    visiting.delete(id);
    visited.add(id);
    return false;
  };
  return model.nodes.some((node) => visit(node.id));
}
