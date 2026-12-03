import type { LayoutDirection } from "./types";
import type { LayoutPoint } from "../layout/types";

export type PortSide = "top" | "right" | "bottom" | "left";

export interface EdgeEndpoints {
  start: LayoutPoint;
  end: LayoutPoint;
  sourceSide: PortSide;
  targetSide: PortSide;
}

export interface EndpointShape {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function chooseEdgeEndpoints(
  source: EndpointShape,
  target: EndpointShape,
  direction: LayoutDirection,
  parallelOffset = 0,
  preferredSourceSide?: PortSide,
  preferredTargetSide?: PortSide,
): EdgeEndpoints {
  const sourceCenter = center(source);
  const targetCenter = center(target);
  const horizontal = Math.abs(targetCenter.x - sourceCenter.x) >= Math.abs(targetCenter.y - sourceCenter.y);
  const preferHorizontal = horizontal || direction === "LR" || direction === "RL";
  let sourceSide: PortSide;
  let targetSide: PortSide;

  if (preferHorizontal) {
    sourceSide = targetCenter.x >= sourceCenter.x ? "right" : "left";
    targetSide = sourceSide === "right" ? "left" : "right";
  } else {
    sourceSide = targetCenter.y >= sourceCenter.y ? "bottom" : "top";
    targetSide = sourceSide === "bottom" ? "top" : "bottom";
  }

  sourceSide = preferredSourceSide || sourceSide;
  targetSide = preferredTargetSide || targetSide;
  return {
    start: pointOnSide(source, sourceSide, parallelOffset),
    end: pointOnSide(target, targetSide, parallelOffset),
    sourceSide,
    targetSide,
  };
}

export function pointOnSide(node: EndpointShape, side: PortSide, offset = 0): LayoutPoint {
  if (side === "top" || side === "bottom") {
    return {
      x: clamp(node.x + node.width / 2 + offset, node.x + 12, node.x + node.width - 12),
      y: side === "top" ? node.y : node.y + node.height,
    };
  }
  return {
    x: side === "left" ? node.x : node.x + node.width,
    y: clamp(node.y + node.height / 2 + offset, node.y + 12, node.y + node.height - 12),
  };
}

function center(node: EndpointShape): LayoutPoint {
  return { x: node.x + node.width / 2, y: node.y + node.height / 2 };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
