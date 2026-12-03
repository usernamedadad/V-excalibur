import type { DiagramDirection } from "../ir/types";

export type LayoutDirection = DiagramDirection;

export interface RoutingOptions {
  clearance?: number;
  parallelSpacing?: number;
  crossingPenalty?: number;
  sharedChannelPenalty?: number;
  maxCrossingPasses?: number;
  crossingRepairAlternates?: boolean;
  crossingRepairPortVariants?: boolean;
  maxCrossingPortSearches?: number;
  crossingRepairEdgeLimit?: number;
  feedbackMargin?: number;
  conflictGridSearch?: boolean;
  maxGridExpansions?: number;
  maxGridPoints?: number;
  channelMargin?: number;
}
