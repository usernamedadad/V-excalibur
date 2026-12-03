export type ExcalidrawSemanticRole =
  | "document-title"
  | "node-description"
  | "container"
  | "container-title"
  | "node"
  | "node-title"
  | "member"
  | "divider"
  | "decoration"
  | "edge-label"
  | "edge";

export interface AutoFlowElementData {
  semanticId: string;
  role: ExcalidrawSemanticRole;
  schemaVersion: 2;
  semanticRevision: number;
  sectionRole?: string;
  memberIndex?: number;
  memberFormat?: "semantic-entry";
  routeMode?: "compiled-tree" | "compiled-orthogonal";
  labelPositionLocked?: boolean;
}

export interface ExcalidrawSkeletonElement extends Record<string, unknown> {
  id: string;
  type: "rectangle" | "ellipse" | "diamond" | "text" | "arrow" | "line";
  x: number;
  y: number;
  customData: { autoflow: AutoFlowElementData };
}
