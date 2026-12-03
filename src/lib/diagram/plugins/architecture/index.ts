import { createStructuralPlugin, diagnostic } from "../shared";
import { buildDirectedLayoutGraph } from "../layoutHints";

export const architecturePlugin = createStructuralPlugin("architecture", (model) => {
  if (model.nodes.length < 6 || model.containers.length > 0) return [];
  return [diagnostic(
    "architecture-flat-boundaries",
    "info",
    "较复杂的架构尚未表达系统、区域或责任边界",
  )];
}, (model) => buildDirectedLayoutGraph(model, { architecture: true }));
