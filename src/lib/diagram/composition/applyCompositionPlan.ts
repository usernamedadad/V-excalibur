import type { LayoutGraph } from "../layout/types";
import type { CompositionPlan } from "./types";

export function applyCompositionPlan(graph: LayoutGraph, plan: CompositionPlan): LayoutGraph {
  const moduleById = new Map(plan.modules.map((item) => [item.sourceId, item]));
  const relationById = new Map(plan.relations.map((item) => [item.sourceId, item]));
  return {
    ...graph,
    metadata: { ...graph.metadata,
      ...(plan.intent ? { composition: { ...plan.intent } } : {}),
      ...(plan.layoutFamily ? { layoutFamily: plan.layoutFamily } : {}),
    },
    containers: graph.containers.map((container) => ({
      ...container,
      paletteRole: moduleById.get(container.id)?.paletteRole,
    })),
    edges: graph.edges.map((edge) => {
      const relation = relationById.get(edge.id);
      if (!relation) return edge;
      return {
        ...edge,
        data: {
          ...edge.data,
          compositionRole: relation.role,
          channelIntent: relation.channelIntent,
          layoutSourceElementId: relation.layoutSourceElementId,
          layoutTargetElementId: relation.layoutTargetElementId,
        },
      };
    }),
  };
}
