import type { LayoutGraphInput } from "../plugins/types";
import type { CompositionPlan } from "./types";

export function compositionPlanToLayoutGraphInput(plan: CompositionPlan): LayoutGraphInput {
  return {
    id: plan.layoutGraphId,
    ...(plan.layoutFamily ? { layoutFamily: plan.layoutFamily } : {}),
    children: plan.placements.map((item) => ({
      id: item.sourceId,
      parentId: item.layoutParentId,
      width: item.preferredWidth,
      height: item.preferredHeight,
      rank: item.rank,
      order: item.order,
      laneId: item.laneId,
      backboneIndex: item.backboneIndex,
    })),
    edges: plan.relations.map((item) => ({
      id: item.sourceId,
      sourceId: item.layoutSourceElementId,
      targetId: item.layoutTargetElementId,
      routingPriority: item.routingPriority,
    })),
    primaryBackbone: [...plan.layoutBackbone],
    horizontalGap: plan.spacing.horizontal,
    verticalGap: plan.spacing.vertical,
  };
}
