import type { DiagramDirection } from "../ir/types";

export interface LayoutPoint {
  x: number;
  y: number;
}

export interface LayoutTextSection {
  role: "title" | "attributes" | "methods" | "fields" | "body";
  lines: string[];
  height: number;
  /** One entry per semantic member; soft wrapping stays inside its editable text element. */
  entries?: { text: string; index: number; height: number }[];
}

export interface LayoutPort {
  id: string;
  role: "input" | "output" | "bidirectional";
  side: "top" | "right" | "bottom" | "left" | "auto";
  label?: string;
  x?: number;
  y?: number;
}

export interface LayoutNode {
  presentation?: "item" | "card";
  id: string;
  kind: string;
  label: string;
  parentId?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  sections: LayoutTextSection[];
  ports: LayoutPort[];
  positionLocked: boolean;
  sizeLocked?: boolean;
  rank?: number;
  order: number;
  laneId?: string;
  backboneIndex?: number;
}

export interface LayoutContainer {
  readingDirection?: DiagramDirection;
  foldedFlow?: boolean;
  headingWidth?: number;
  titleLines?: string[];
  descriptionLines?: string[];
  headingHeight?: number;
  headingFontSize?: number;
  sourceKind?: "node" | "container";
  id: string;
  kind: string;
  label: string;
  parentId?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  titleHeight: number;
  positionLocked: boolean;
  order: number;
  paletteRole?: "neutral" | "accent-1" | "accent-2" | "accent-3" | "accent-4";
}

export interface LayoutEdge {
  labelMeasurement?: import("./textMetrics").TextBlockMeasurement;
  id: string;
  kind: string;
  sourceId: string;
  targetId: string;
  sourcePortId?: string;
  targetPortId?: string;
  label?: string;
  directed: boolean;
  points: LayoutPoint[];
  labelBounds?: { x: number; y: number; width: number; height: number };
  routeLocked: boolean;
  routingPriority: number;
  data?: Record<string, unknown>;
}

export interface LayoutGraph {
  id: string;
  revision: number;
  direction: DiagramDirection;
  width: number;
  height: number;
  horizontalGap: number;
  verticalGap: number;
  containerPadding: number;
  nodes: LayoutNode[];
  containers: LayoutContainer[];
  edges: LayoutEdge[];
  primaryBackbone: string[];
  metadata: {
    moduleLayout?: import("../composition/moduleLayout").ModuleLayoutIntent;
    containedEdgeIds?: string[];
    handDrawnText?: boolean;
    composition?: import("../composition/intent").CompositionIntent;
    engine: "unlaid" | "elk" | "specialized";
    engineVersion?: string;
    seed: number;
    durationMs?: number;
    layoutStrategy: string;
    layoutFamily?: "time-lanes";
  };
}

export interface LayoutEngineOptions {
  preferWorker?: boolean;
  workerThreshold?: number;
  signal?: AbortSignal;
}
