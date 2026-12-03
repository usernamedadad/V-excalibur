import type { ZodType } from "zod";
import type {
  DiagramDiagnostic,
  DiagramKind,
  DiagramSemanticModel,
  DiagramSupportLevel,
} from "../ir/types";
import type { LayoutGraph } from "../layout/types";

export interface LayoutGraphInput {
  id: string;
  /** Composition family is independent of the semantic diagram kind. */
  layoutFamily?: "time-lanes";
  children: LayoutChildInput[];
  edges: LayoutEdgeInput[];
  primaryBackbone: string[];
  horizontalGap?: number;
  verticalGap?: number;
}

export interface LayoutChildInput {
  id: string;
  parentId?: string;
  width?: number;
  height?: number;
  rank?: number;
  order: number;
  laneId?: string;
  backboneIndex?: number;
}

export interface LayoutEdgeInput {
  id: string;
  sourceId: string;
  targetId: string;
  routingPriority: number;
}

export interface DiagramKindPlugin {
  kind: DiagramKind;
  supportLevel: DiagramSupportLevel;
  semanticSchema: ZodType<DiagramSemanticModel>;
  normalize(input: unknown): DiagramSemanticModel;
  validate(model: DiagramSemanticModel): DiagramDiagnostic[];
  buildLayoutGraph(model: DiagramSemanticModel): LayoutGraphInput;
  layout?(graph: LayoutGraph): LayoutGraph | Promise<LayoutGraph>;
  /** A specialized layout can decline unsupported topology or user constraints. */
  canLayout?(graph: LayoutGraph): boolean;
}
