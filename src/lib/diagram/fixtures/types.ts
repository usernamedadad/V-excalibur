export type FixtureKind =
  | "flowchart"
  | "swimlane"
  | "architecture"
  | "network"
  | "data-flow"
  | "data-pipeline"
  | "class"
  | "er"
  | "sequence"
  | "state"
  | "activity"
  | "mindmap"
  | "organization"
  | "bpmn";

export interface GenerationFixture {
  id: string;
  kind: FixtureKind;
  locale: "zh" | "en";
  prompt: string;
  requiredConcepts: string[];
  requiredRelations: [string, string][];
  conceptAliases?: Record<string, string[]>;
  maxNodes?: number;
  relationMaxHops?: number;
  conceptMatchMode?: "labels";
}

export interface EditFixture {
  id: string;
  baseFixtureId: string;
  instruction: string;
  expectedStableConcepts: string[];
  expectedChangedConcepts: string[];
}
