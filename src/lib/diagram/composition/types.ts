import type { DiagramDirection, DiagramKind } from "../ir/types";

export type CompositionElementKind = "node" | "container";
export type CompositionRelationRole = "primary" | "auxiliary";
export type CompositionChannelIntent = "main" | "local" | "cross-module" | "feedback";
export type CompositionPaletteRole = "neutral" | "accent-1" | "accent-2" | "accent-3" | "accent-4";

export interface CompositionPlacement {
  sourceId: string;
  elementKind: CompositionElementKind;
  parentModuleId?: string;
  rank?: number;
  order: number;
  preferredWidth?: number;
  preferredHeight?: number;
  layoutParentId?: string;
  laneId?: string;
  backboneIndex?: number;
  alignmentGroupId?: string;
}

export interface CompositionModule {
  sourceId: string;
  parentModuleId?: string;
  memberIds: string[];
  order: number;
  paletteRole: CompositionPaletteRole;
}

export interface CompositionRelation {
  sourceId: string;
  sourceElementId: string;
  targetElementId: string;
  layoutSourceElementId: string;
  layoutTargetElementId: string;
  role: CompositionRelationRole;
  channelIntent: CompositionChannelIntent;
  routingPriority: number;
}

export interface CompositionPlan {
  moduleLayout?: import("./moduleLayout").ModuleLayoutIntent;
  presentation?: import("./presentation").CanvasPresentation;
  intent?: import("./intent").CompositionIntent;
  id: string;
  documentId: string;
  semanticRevision: number;
  layoutGraphId: string;
  layoutStrategy: DiagramKind;
  layoutFamily?: "time-lanes";
  direction: DiagramDirection;
  spacing: {
    horizontal: number;
    vertical: number;
  };
  placements: CompositionPlacement[];
  modules: CompositionModule[];
  relations: CompositionRelation[];
  layoutBackbone: string[];
  primaryPath: string[];
  readingOrder: string[];
  rootElementIds: string[];
}

export interface CompositionPlanIssue {
  code: string;
  message: string;
  sourceIds: string[];
}
