import { createStructuralPlugin, diagnostic } from "../shared";
import { buildDirectedLayoutGraph } from "../layoutHints";

export const dataFlowPlugin = createStructuralPlugin("data-flow", (model) => {
  const undirected = model.edges.filter((edge) => !edge.directed).map((edge) => edge.id);
  return undirected.length
    ? [diagnostic("data-flow-undirected", "warning", "数据流必须标明流动方向", undirected)]
    : [];
}, (model) => buildDirectedLayoutGraph(model));
