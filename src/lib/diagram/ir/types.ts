export const DIAGRAM_KINDS = [
  "generic",
  "flowchart",
  "swimlane",
  "architecture",
  "network",
  "data-flow",
  "data-pipeline",
  "class",
  "er",
  "sequence",
  "state",
  "activity",
  "mindmap",
  "organization",
  "roadmap",
  "bpmn",
] as const;

export type DiagramKind = (typeof DIAGRAM_KINDS)[number];
export type DiagramDirection = "TD" | "LR" | "BT" | "RL";
export type DiagramDetailLevel = "overview" | "standard" | "detailed";
export type DiagramProjectionKind = "excalidraw" | "mermaid";
export type DiagramSupportLevel = "experimental" | "stable";

export interface DiagramIntent {
  moduleLayout?: import("../composition/moduleLayout").ModuleLayoutIntent;
  userSelectedDirection?: boolean;
  canvas?: import("../composition/presentation").CanvasPresentation;
  composition?: import("../composition/intent").CompositionIntent;
  title: string;
  kind: DiagramKind;
  direction: DiagramDirection;
  detailLevel: DiagramDetailLevel;
  audience?: string;
  emphasis?: string[];
  confidence: number;
  userSelectedKind: boolean;
}

export interface SemanticPort {
  id: string;
  role: "input" | "output" | "bidirectional";
  side?: "top" | "right" | "bottom" | "left" | "auto";
  label?: string;
  locked?: boolean;
}

export interface SemanticNode {
  id: string;
  kind: string;
  label: string;
  parentId?: string;
  description?: string;
  importance?: "primary" | "secondary" | "supporting";
  ports?: SemanticPort[];
  data?: Record<string, unknown>;
}

export interface SemanticContainer {
  id: string;
  kind: string;
  label: string;
  parentId?: string;
  data?: Record<string, unknown>;
}

export interface SemanticEdge {
  id: string;
  kind: string;
  sourceId: string;
  targetId: string;
  sourcePortId?: string;
  targetPortId?: string;
  label?: string;
  directed: boolean;
  importance?: "primary" | "secondary" | "supporting";
  data?: Record<string, unknown>;
}

export interface DiagramSemanticModel {
  nodes: SemanticNode[];
  containers: SemanticContainer[];
  edges: SemanticEdge[];
  data?: Record<string, unknown>;
}

export interface ElementLock {
  elementId: string;
  position?: boolean;
  size?: boolean;
  style?: boolean;
  route?: boolean;
}

export interface LayoutConstraints {
  direction: DiagramDirection;
  horizontalGap: number;
  verticalGap: number;
  containerPadding: number;
  locks: ElementLock[];
  order?: string[];
}

export interface ProjectionBase {
  semanticRevision: number;
  updatedAt: string;
}

export interface ExcalidrawProjection extends ProjectionBase {
  elements: Record<string, unknown>[];
  appState?: Record<string, unknown>;
  files?: Record<string, unknown>;
}

export interface DrawioProjection extends ProjectionBase {
  xml: string;
}

export interface MermaidProjection extends ProjectionBase {
  code: string;
  lossy: boolean;
  omittedFeatures?: string[];
}

export interface ProvenanceRecord {
  id: string;
  type: "user" | "file" | "link" | "knowledge-pack" | "model" | "search" | "migration";
  name: string;
  sourceId?: string;
  url?: string;
  accessedAt: string;
}

export interface DiagramDiagnostic {
  code: string;
  severity: "error" | "warning" | "info";
  message: string;
  elementIds?: string[];
}

export interface DiagramDocument {
  schemaVersion: 2;
  id: string;
  revision: number;
  kind: DiagramKind;
  supportLevel: DiagramSupportLevel;
  intent: DiagramIntent;
  semantic: DiagramSemanticModel;
  constraints: LayoutConstraints;
  projections: {
    excalidraw?: ExcalidrawProjection;
    drawio?: DrawioProjection;
    mermaid?: MermaidProjection;
  };
  provenance: ProvenanceRecord[];
  diagnostics: DiagramDiagnostic[];
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMigrationState {
  sourceSchema: "legacy-excalidraw" | "legacy-mermaid" | "legacy-skeleton" | "diagram-ir-v2";
  status: "not-needed" | "migrated" | "read-only";
  migratedAt?: string;
  error?: string;
}
