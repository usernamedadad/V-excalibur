export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point {
  width: number;
  height: number;
}

export interface QualityNode {
  id: string;
  bounds: Rect;
  textBounds?: Rect;
  containerId?: string;
  rank?: number;
  order?: number;
  laneId?: string;
  backboneIndex?: number;
}

export interface QualityEdge {
  id: string;
  sourceId: string;
  targetId: string;
  points: Point[];
  labelBounds?: Rect;
}

export interface QualityScene {
  readingLayouts?: Record<string, { direction: "TD" | "LR" | "BT" | "RL"; folded: boolean }>;
  nodes: QualityNode[];
  edges: QualityEdge[];
  containers?: QualityNode[];
  direction?: "TD" | "LR" | "BT" | "RL";
  primaryBackbone?: string[];
}

export type DiagnosticSeverity = "error" | "warning";

export type DiagnosticCode =
  | "node-overlap"
  | "edge-through-node"
  | "invalid-endpoint"
  | "text-overflow"
  | "container-overflow"
  | "edge-crossing"
  | "label-collision"
  | "alignment-deviation"
  | "spacing-deviation"
  | "grouping-violation"
  | "reading-order-violation";

export interface QualityDiagnostic {
  code: DiagnosticCode;
  severity: DiagnosticSeverity;
  elementIds: string[];
  message: string;
}

export interface QualityMetrics {
  nodeOverlapCount: number;
  edgeThroughNodeCount: number;
  invalidEndpointCount: number;
  textOverflowCount: number;
  containerOverflowCount: number;
  edgeCrossingCount: number;
  bendCount: number;
  labelCollisionCount: number;
  alignmentDeviationCount: number;
  spacingDeviationCount: number;
  groupingViolationCount: number;
  readingOrderViolationCount: number;
  spaceUtilization: number;
}

export interface QualityReport {
  passed: boolean;
  metrics: QualityMetrics;
  diagnostics: QualityDiagnostic[];
}
