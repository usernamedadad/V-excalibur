import type {
  DiagramDetailLevel,
  DiagramDirection,
  DiagramKind,
} from "../ir/types";

export interface IntentAnalysis {
  composition?: import("../composition/intent").CompositionIntent;
  kind: DiagramKind;
  direction: DiagramDirection;
  detailLevel: DiagramDetailLevel;
  confidence: number;
  userSelectedKind: boolean;
  userSelectedDirection?: boolean;
  reasons: string[];
}

export interface PlanningSource {
  id?: string;
  type: "file" | "link" | "knowledge-pack" | "search";
  name: string;
  content: string;
  url?: string;
}

export interface FactCard {
  id: string;
  title: string;
  facts: string[];
  sourceName: string;
  sourceUrl?: string;
  capturedAt: string;
}

export interface KnowledgeRouteDecision {
  useModelKnowledge: boolean;
  useDomainKnowledge: boolean;
  searchRequired: boolean;
  reasons: string[];
}

export interface DiagramPlanRequest {
  projection?: "excalidraw";
  prompt: string;
  direction?: DiagramDirection;
  preferredKind?: DiagramKind;
  detailLevel?: DiagramDetailLevel;
  sources?: PlanningSource[];
}
