import type { DiagramDocument, SemanticEdge } from "../ir/types";
import type { LayoutGraphInput } from "../plugins/types";
import { pairedReturnIds } from "../layout/pairedReturns";
import type {
  CompositionChannelIntent,
  CompositionModule,
  CompositionPaletteRole,
  CompositionPlacement,
  CompositionPlan,
  CompositionRelation,
} from "./types";

const PALETTE_ROLES: CompositionPaletteRole[] = ["accent-1", "accent-2", "accent-3", "accent-4"];

export function buildCompositionPlan(
  document: DiagramDocument,
  hints: LayoutGraphInput,
): CompositionPlan {
  const hintById = new Map(hints.children.map((item) => [item.id, item]));
  const edgeHintById = new Map(hints.edges.map((item) => [item.id, item]));
  const placements = buildPlacements(document, hintById);
  const placementById = new Map(placements.map((item) => [item.sourceId, item]));
  const primaryPath = continuousPrimaryPath(hints.primaryBackbone, document.semantic.edges);
  const modules = buildModules(document, placementById);
  const pairedReturns = pairedReturnIds(document.semantic.edges);
  const relations = document.semantic.edges.map((edge) => buildRelation(
    edge,
    edgeHintById.get(edge.id),
    primaryPath,
    placementById,
    hints.layoutFamily,
    pairedReturns.has(edge.id),
  ));
  const readingOrder = [...placements]
    .sort(hints.layoutFamily === "time-lanes" ? compareTemporalPlacements : comparePlacements)
    .map((item) => item.sourceId);

  return {
    ...(document.intent.moduleLayout ? { moduleLayout: document.intent.moduleLayout } : {}),
    ...(document.intent.canvas ? { presentation: document.intent.canvas } : {}),
    ...(document.intent.composition ? { intent: { ...document.intent.composition } } : {}),
    id: `${document.id}:composition:${document.revision}`,
    documentId: document.id,
    semanticRevision: document.revision,
    layoutGraphId: hints.id,
    layoutStrategy: document.kind,
    ...(hints.layoutFamily ? { layoutFamily: hints.layoutFamily } : {}),
    direction: document.constraints.direction,
    spacing: {
      horizontal: Math.max(document.constraints.horizontalGap, hints.horizontalGap ?? 0),
      vertical: Math.max(document.constraints.verticalGap, hints.verticalGap ?? 0),
    },
    placements,
    modules,
    relations,
    layoutBackbone: [...hints.primaryBackbone],
    primaryPath,
    readingOrder,
    rootElementIds: readingOrder.filter((id) => !placementById.get(id)?.parentModuleId),
  };
}

function buildPlacements(
  document: DiagramDocument,
  hints: Map<string, LayoutGraphInput["children"][number]>,
): CompositionPlacement[] {
  const containerCount = document.semantic.containers.length;
  const containers = document.semantic.containers.map((container, index) => placement(
    container.id,
    "container",
    container.parentId,
    hints.get(container.id),
    index,
  ));
  const nodes = document.semantic.nodes.map((node, index) => placement(
    node.id,
    "node",
    node.parentId,
    hints.get(node.id),
    containerCount + index,
  ));
  return [...containers, ...nodes];
}

function placement(
  sourceId: string,
  elementKind: CompositionPlacement["elementKind"],
  semanticParentId: string | undefined,
  hint: LayoutGraphInput["children"][number] | undefined,
  fallbackOrder: number,
): CompositionPlacement {
  const laneId = hint?.laneId;
  const rank = hint?.rank;
  return {
    sourceId,
    elementKind,
    parentModuleId: semanticParentId,
    rank,
    order: hint?.order ?? fallbackOrder,
    preferredWidth: hint?.width,
    preferredHeight: hint?.height,
    layoutParentId: hint?.parentId,
    laneId,
    backboneIndex: hint?.backboneIndex,
    alignmentGroupId: laneId ? `lane:${laneId}` : rank !== undefined ? `rank:${rank}` : undefined,
  };
}

function buildModules(
  document: DiagramDocument,
  placements: Map<string, CompositionPlacement>,
): CompositionModule[] {
  return document.semantic.containers.map((container, index) => ({
    sourceId: container.id,
    parentModuleId: container.parentId,
    memberIds: [...placements.values()]
      .filter((item) => item.parentModuleId === container.id)
      .sort(comparePlacements)
      .map((item) => item.sourceId),
    order: placements.get(container.id)?.order ?? index,
    paletteRole: PALETTE_ROLES[index % PALETTE_ROLES.length] ?? "neutral",
  }));
}

function buildRelation(
  edge: SemanticEdge,
  hint: LayoutGraphInput["edges"][number] | undefined,
  primaryPath: string[],
  placements: Map<string, CompositionPlacement>,
  layoutFamily?: "time-lanes",
  pairedReturn = false,
): CompositionRelation {
  const primary = isPrimarySegment(edge, primaryPath);
  const channel = channelIntent(edge, placements, primaryPath, layoutFamily, pairedReturn);
  return {
    sourceId: edge.id,
    sourceElementId: edge.sourceId,
    targetElementId: edge.targetId,
    layoutSourceElementId: hint?.sourceId ?? edge.sourceId,
    layoutTargetElementId: hint?.targetId ?? edge.targetId,
    role: primary ? "primary" : "auxiliary",
    channelIntent: primary && channel === "local" ? "main" : channel,
    routingPriority: hint?.routingPriority ?? 50,
  };
}

function channelIntent(
  edge: SemanticEdge,
  placements: Map<string, CompositionPlacement>,
  primaryPath: string[],
  layoutFamily?: "time-lanes",
  pairedReturn = false,
): CompositionChannelIntent {
  const source = placements.get(edge.sourceId);
  const target = placements.get(edge.targetId);
  const explicitIntent = edge.data?.channelIntent ?? edge.data?.relationRole;
  if (explicitIntent === "feedback" || edge.kind.toLowerCase() === "feedback") return "feedback";
  // A response travels back on its request interface, not around the entire
  // diagram as an inferred feedback loop. Explicit feedback above still wins.
  if (pairedReturn) return source?.parentModuleId !== target?.parentModuleId
    && (source?.parentModuleId || target?.parentModuleId) ? "cross-module" : "local";
  const sourceBackboneIndex = primaryPath.indexOf(edge.sourceId);
  const targetBackboneIndex = primaryPath.indexOf(edge.targetId);
  if (edge.directed && sourceBackboneIndex >= 0 && targetBackboneIndex >= 0
    && targetBackboneIndex < sourceBackboneIndex) {
    return "feedback";
  }
  if (layoutFamily !== "time-lanes" && edge.directed && source?.rank !== undefined && target?.rank !== undefined && target.rank < source.rank) {
    return "feedback";
  }
  if (source?.parentModuleId !== target?.parentModuleId && (source?.parentModuleId || target?.parentModuleId)) {
    return "cross-module";
  }
  return "local";
}

function continuousPrimaryPath(candidate: string[], edges: SemanticEdge[]): string[] {
  const unique = candidate.filter((id, index) => candidate.indexOf(id) === index);
  let best: string[] = [];
  let current: string[] = [];
  for (const id of unique) {
    if (!current.length || hasPathSegment(current[current.length - 1], id, edges)) current.push(id);
    else current = [id];
    if (current.length > best.length) best = [...current];
  }
  return best;
}

function hasPathSegment(sourceId: string, targetId: string, edges: SemanticEdge[]): boolean {
  return edges.some((edge) => edge.sourceId === sourceId && edge.targetId === targetId
    || edge.sourceId === targetId && edge.targetId === sourceId);
}

function isPrimarySegment(edge: SemanticEdge, primaryPath: string[]): boolean {
  return primaryPath.some((sourceId, index) => {
    const targetId = primaryPath[index + 1];
    if (!targetId) return false;
    return edge.sourceId === sourceId && edge.targetId === targetId
      || edge.sourceId === targetId && edge.targetId === sourceId;
  });
}

function comparePlacements(left: CompositionPlacement, right: CompositionPlacement): number {
  return left.order - right.order
    || (left.elementKind === right.elementKind ? 0 : left.elementKind === "container" ? -1 : 1)
    || left.sourceId.localeCompare(right.sourceId);
}

function compareTemporalPlacements(left: CompositionPlacement, right: CompositionPlacement): number {
  return (left.rank ?? -1) - (right.rank ?? -1)
    || (left.elementKind === right.elementKind ? 0 : left.elementKind === "container" ? -1 : 1)
    || comparePlacements(left, right);
}
