export const SCENE_SCHEMA_VERSION = 1 as const;

export type SceneSemanticRole =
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

export interface DiagramSceneSourceRef {
  kind: "diagram";
  documentId: string;
  revision: number;
  semanticId: string;
  role: SceneSemanticRole;
  sectionRole?: string;
  memberIndex?: number;
  memberFormat?: "semantic-entry";
}

export interface VisualSceneSourceRef {
  kind: "visual";
  documentId: string;
  revision: number;
  semanticId: string;
  role: "visual-part";
  instanceId?: string;
  parentId?: string;
}

export type SceneSourceRef = DiagramSceneSourceRef | VisualSceneSourceRef;

export interface SceneStyle {
  backgroundColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  strokeStyle?: "solid" | "dashed" | "dotted";
  fillStyle?: "solid" | "hachure" | "cross-hatch";
  roughness?: number;
  opacity?: number;
  roundness?: { type: number } | null;
}

interface SceneElementBase {
  id: string;
  angle?: number;
  x: number;
  y: number;
  order: number;
  groupIds?: string[];
  style?: SceneStyle;
  sourceRef: SceneSourceRef;
}

export interface SceneShape extends SceneElementBase {
  type: "shape";
  shape: "rectangle" | "ellipse" | "diamond" | "cylinder";
  width: number;
  height: number;
}

export interface SceneText extends SceneElementBase {
  type: "text";
  text: string;
  fontFamily?: number;
  fontSize?: number;
  fontWeight?: number;
  textAlign?: "left" | "center" | "right";
  verticalAlign?: "top" | "middle" | "bottom";
}

export interface ScenePoint {
  x: number;
  y: number;
}

export interface SceneConnectorBinding {
  elementId: string;
}

export interface SceneConnector extends SceneElementBase {
  type: "connector";
  points: ScenePoint[];
  sourceBinding?: SceneConnectorBinding;
  targetBinding?: SceneConnectorBinding;
  directed: boolean;
  startArrowhead?: string | null;
  endArrowhead?: string | null;
}

export type SceneElement = SceneShape | SceneText | SceneConnector;

export interface SceneDocument {
  schemaVersion: typeof SCENE_SCHEMA_VERSION;
  id: string;
  sourceDocumentId: string;
  sourceRevision: number;
  width: number;
  height: number;
  elements: SceneElement[];
}
