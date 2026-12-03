import { buildLayoutGraph } from "../../layout/buildLayoutGraph";
import type { LayoutGraph, LayoutPoint } from "../../layout/types";
import type { DiagramDocument } from "../../ir/types";
import type { AutoFlowElementData } from "./types";

type SceneElement = Record<string, unknown> & {
  type?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  points?: [number, number][];
  customData?: { autoflow?: AutoFlowElementData };
};

export function layoutGraphFromExcalidrawProjection(
  document: DiagramDocument,
  elements: Record<string, unknown>[] = document.projections.excalidraw?.elements || [],
): LayoutGraph {
  const graph = buildLayoutGraph(document);
  const scene = elements as SceneElement[];
  const geometry = new Map<string, SceneElement>();
  for (const element of scene) {
    const metadata = element.customData?.autoflow;
    if (!metadata || !["node", "node-title", "container", "edge", "edge-label"].includes(metadata.role)) continue;
    geometry.set(`${metadata.semanticId}:${metadata.role}`, element);
  }
  graph.nodes = graph.nodes.map((node) => applyBox(node, geometry.get(`${node.id}:node`) ?? geometry.get(`${node.id}:node-title`)));
  graph.containers = graph.containers.map((container) => applyBox(container, geometry.get(`${container.id}:container`)));
  graph.edges = graph.edges.map((edge) => {
    const element = geometry.get(`${edge.id}:edge`);
    const label = geometry.get(`${edge.id}:edge-label`);
    const labelBounds = label && [label.x, label.y, label.width, label.height].every(value => typeof value === "number" && Number.isFinite(value))
      && Number(label.width) > 0 && Number(label.height) > 0
      ? { x: label.x!, y: label.y!, width: label.width!, height: label.height! } : undefined;
    return { ...edge, points: absolutePoints(element), ...(labelBounds ? { labelBounds } : {}) };
  });
  return graph;
}

function applyBox<T extends { x: number; y: number; width: number; height: number }>(value: T, element?: SceneElement): T {
  if (!element) return value;
  return {
    ...value,
    x: finite(element.x, value.x),
    y: finite(element.y, value.y),
    width: positive(element.width, value.width),
    height: positive(element.height, value.height),
  };
}

function absolutePoints(element?: SceneElement): LayoutPoint[] {
  if (!element?.points?.length) return [];
  const x = finite(element.x, 0);
  const y = finite(element.y, 0);
  return element.points.map(([pointX, pointY]) => ({ x: x + pointX, y: y + pointY }));
}

function finite(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function positive(value: unknown, fallback: number): number {
  const result = finite(value, fallback);
  return result > 0 ? result : fallback;
}
