import type { DiagramDocument } from "../ir/types";
import type { LayoutGraphInput } from "../plugins/types";
import { calculateSemanticNodeSize, type TextWidthMeasurer } from "./textMetrics";
import type { LayoutContainer, LayoutGraph, LayoutNode } from "./types";

export function buildLayoutGraph(
  document: DiagramDocument,
  previous?: LayoutGraph,
  measureWidth?: TextWidthMeasurer,
  hints?: LayoutGraphInput,
  measuredSizes?: Record<string, import("./textMetrics").SemanticNodeSize>,
): LayoutGraph {
  const previousNodes = new Map(previous?.nodes.map((node) => [node.id, node]));
  const previousContainers = new Map(previous?.containers.map((container) => [container.id, container]));
  const locks = new Map(document.constraints.locks.map((lock) => [lock.elementId, lock]));
  const childHints = new Map(hints?.children.map((child) => [child.id, child]));
  const edgeHints = new Map(hints?.edges.map((edge) => [edge.id, edge]));

  const nodes: LayoutNode[] = document.semantic.nodes.map((node) => {
    const size = structuredClone(measuredSizes?.[node.id] ?? calculateSemanticNodeSize(node, measureWidth));
    // The usable centre of a milestone diamond is narrower than its bounds.
    if (document.kind === "roadmap" && node.kind === "milestone") {
      size.width *= 1.5;
      size.height *= 1.5;
    }
    const old = previousNodes.get(node.id);
    const hint = childHints.get(node.id);
    return {
      id: node.id,
      kind: node.kind,
      label: node.label,
      parentId: node.parentId,
      x: old?.x || 0,
      y: old?.y || 0,
      width: old && old.width > 0 && locks.get(node.id)?.size ? old.width : size.width,
      height: old && old.height > 0 && locks.get(node.id)?.size ? old.height : size.height,
      sections: size.sections,
      ports: (node.ports || []).map((port) => ({ ...port, side: port.side || "auto" })),
      positionLocked: Boolean(old && locks.get(node.id)?.position),
      sizeLocked: Boolean(old && locks.get(node.id)?.size),
      rank: hint?.rank,
      order: hint?.order ?? document.semantic.containers.length + document.semantic.nodes.indexOf(node),
      laneId: hint?.laneId,
      backboneIndex: hint?.backboneIndex,
    };
  });

  const containers: LayoutContainer[] = document.semantic.containers.map((container) => {
    const old = previousContainers.get(container.id);
    const hint = childHints.get(container.id);
    return {
      id: container.id,
      kind: container.kind,
      label: container.label,
      parentId: container.parentId,
      x: old?.x || 0,
      y: old?.y || 0,
      width: old && old.width > 0 && locks.get(container.id)?.size ? old.width : Math.max(260, old?.width || 0),
      height: old && old.height > 0 && locks.get(container.id)?.size ? old.height : Math.max(180, old?.height || 0),
      titleHeight: 40,
      positionLocked: Boolean(old && locks.get(container.id)?.position),
      order: hint?.order ?? document.semantic.containers.indexOf(container),
    };
  });

  return {
    id: document.id,
    revision: document.revision,
    direction: document.constraints.direction,
    width: 0,
    height: 0,
    horizontalGap: Math.max(document.constraints.horizontalGap, hints?.horizontalGap || 0),
    verticalGap: Math.max(document.constraints.verticalGap, hints?.verticalGap || 0),
    containerPadding: document.constraints.containerPadding,
    nodes,
    containers,
    edges: document.semantic.edges.map((edge) => {
      const hint = edgeHints.get(edge.id);
      const old = previous?.edges.find((item) => item.id === edge.id);
      const routeLocked = Boolean(locks.get(edge.id)?.route);
      return {
        ...edge,
        points: old?.points || [],
        ...(routeLocked && old?.label === edge.label && old?.labelBounds ? { labelBounds: { ...old.labelBounds } } : {}),
        routeLocked,
        routingPriority: hint?.routingPriority ?? 50,
      };
    }),
    primaryBackbone: hints?.primaryBackbone || [],
    metadata: {
      engine: "unlaid",
      seed: stableSeed(document.id, document.revision),
      layoutStrategy: document.kind,
    },
  };
}

function stableSeed(id: string, revision: number): number {
  let hash = revision || 1;
  for (let index = 0; index < id.length; index += 1) hash = Math.imul(hash ^ id.charCodeAt(index), 16777619);
  return Math.abs(hash | 0) || 1;
}
