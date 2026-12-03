import { createStructuralPlugin, diagnostic } from "../shared";
import { buildDirectedLayoutGraph } from "../layoutHints";

export const swimlanePlugin = createStructuralPlugin("swimlane", (model) => {
  const diagnostics = [];
  if (model.containers.length < 2) {
    diagnostics.push(diagnostic("swimlane-missing-lanes", "warning", "泳道图至少需要两个职责边界"));
  }
  const unassigned = model.nodes.filter((node) => !node.parentId).map((node) => node.id);
  if (unassigned.length) {
    diagnostics.push(diagnostic("swimlane-unassigned-node", "warning", "存在未分配到职责泳道的步骤", unassigned));
  }
  return diagnostics;
}, (model) => buildDirectedLayoutGraph(model, { lanes: true }));
