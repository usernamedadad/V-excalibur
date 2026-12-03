import type { DiagramKind } from "../ir/types";

/** Version separately from v1. These are benchmark contracts, not generation rules. */
// v2.1 adds the explicitly requested operation check; v2 reports remain untouched.
export const TYPED_QUALITY_VERSION = "typed-structure-v2.1";

export interface RelationContract {
  source: string;
  target: string;
  kinds: string[];
  directed: boolean;
  sourceCardinality?: string[];
  targetCardinality?: string[];
}

export interface TypedQualityCriteria {
  relations?: RelationContract[];
  requireTypedMembers?: boolean;
  requirePrimaryKeys?: boolean;
  requiredForeignKeyConcepts?: string[];
  requiredSelfCalls?: string[];
  requiredMessages?: { concept: string; labels: string[]; source: string }[];
  requiredGroups?: string[];
  maxConnectedComponents?: number;
}

export function backbonePolicy(kind: DiagramKind): "diagnostic-only" | "legacy-minimum-0.8" {
  return ["class", "er", "sequence", "mindmap", "network"].includes(kind)
    ? "diagnostic-only" : "legacy-minimum-0.8";
}

// Expectations derive from the original prompts. Do not add aliases after a failing run.
export const batch2QualityCriteria: Record<string, TypedQualityCriteria> = {
  "class-editor": {
    requireTypedMembers: true,
    relations: [{ source: "MoveCommand", target: "Command", kinds: ["realization"], directed: true }],
  },
  "er-library": {
    requirePrimaryKeys: true,
    requiredForeignKeyConcepts: ["副本", "借阅"],
    relations: [["读者", "借阅"], ["副本", "借阅"], ["图书", "副本"]].map(([source, target]) => ({
      source, target, kinds: ["relationship", "identifying", "non-identifying", "one-to-many"],
      directed: false, sourceCardinality: ["1", "1..1"], targetCardinality: ["0..*", "1..*"],
    })),
  },
  "sequence-checkout": {
    requiredSelfCalls: ["订单"],
    requiredMessages: [{ concept: "确认订单", source: "订单",
      labels: ["确认订单", "订单确认", "confirm order", "order confirmed", "order confirmation"] }],
    relations: [["用户", "订单"], ["订单", "库存"], ["订单", "支付"]].map(([source, target]) => ({
      source, target, kinds: ["call"], directed: true,
    })),
  },
  "network-campus": { requiredGroups: ["Staff", "Guest"], maxConnectedComponents: 1 },
  "sequence-laboratory": {
    requiredSelfCalls: ["Analyzer"],
    requiredMessages: [
      { concept: "submit sample", source: "Technician", labels: ["submit sample"] },
      { concept: "calibrate instrument", source: "Analyzer", labels: ["calibrate instrument"] },
      { concept: "measure sample", source: "Analyzer", labels: ["measure sample"] },
      { concept: "store result", source: "Analyzer", labels: ["store result"] },
      { concept: "return result", source: "Analyzer", labels: ["return result"] },
    ],
    relations: [{ source: "Technician", target: "Analyzer", kinds: ["call"], directed: true },
      { source: "Analyzer", target: "Archive", kinds: ["call"], directed: true }],
  },
};
