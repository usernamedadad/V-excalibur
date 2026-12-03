import type { ScenePoint, SceneShape, SceneStyle } from "../scene/types";

export const VISUAL_SCHEMA_VERSION = 1 as const;

export type VisualAbstractionLevel = "simplified" | "balanced" | "detailed";
export type VisualPartRole = "identity" | "structure" | "decoration";

export interface VisualFeature {
  id: string;
  kind: "identity" | "structure";
  description: string;
  required: boolean;
  evidenceIds?: string[];
  /** Source-observed geometry, not a claim that the generated parts already satisfy it. */
  geometry?: {
    axis?: "horizontal" | "vertical" | "diagonal";
    continuous?: boolean;
  };
}

/** Metadata only. Original bytes/text live in an asset or project input, not in the scene. */
export interface VisualSource {
  id: string;
  kind: "text" | "image" | "document" | "link";
  name: string;
  assetId?: string;
  url?: string;
  contentHash?: string;
}

export interface VisualObservation {
  id: string;
  sourceId: string;
  description: string;
  basis: "observed" | "inferred";
  /** Normalized coordinates of a source image; absent for text/document/link evidence. */
  region?: { x: number; y: number; width: number; height: number };
  excerpt?: string;
}

/** Every filled component of fromFeatureId should touch the target feature in the source. */
export interface VisualAttachment {
  id: string;
  kind: "attached";
  fromFeatureId: string;
  toFeatureId: string;
  observationId: string;
}

export type VisualPrimitive =
  | { kind: "shape"; shape: SceneShape["shape"]; x: number; y: number; width: number; height: number }
  | { kind: "text"; text: string; x: number; y: number; fontSize?: number }
  | { kind: "path"; points: ScenePoint[]; closed?: boolean };

export interface VisualPart {
  id: string;
  /** Native rotation in radians; retained through Scene and file roundtrips. */
  angle?: number;
  /** Native canvas grouping, independent of semantic parent and instance identity. */
  groupIds?: string[];
  /** Stable entity owner; several editable primitives may belong to one visual instance. */
  instanceId?: string;
  parentId?: string;
  role: VisualPartRole;
  featureIds: string[];
  primitive: VisualPrimitive;
  style?: SceneStyle;
}

/** Budgets are document policy, never hard-coded limits in the shared Scene IR. */
export interface VisualAbstractionPolicy {
  level: VisualAbstractionLevel;
  maxParts?: number;
  maxPathPoints?: number;
}

export interface VisualDocument {
  schemaVersion: typeof VISUAL_SCHEMA_VERSION;
  id: string;
  revision: number;
  title: string;
  width: number;
  height: number;
  abstraction: VisualAbstractionPolicy;
  sources?: VisualSource[];
  observations?: VisualObservation[];
  features: VisualFeature[];
  attachments?: VisualAttachment[];
  parts: VisualPart[];
}
