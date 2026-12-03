import { describe, expect, it } from "vitest";
import type { LayoutGraph, LayoutNode } from "../layout/types";
import { pathHitsObstacles } from "./geometry";
import { findOrthogonalPath, routeLayoutGraph } from "./orthogonalRouter";

function node(id: string, x: number, y: number, width = 100, height = 60): LayoutNode {
  return { id, kind: "service", label: id, x, y, width, height, sections: [], ports: [], positionLocked: false, order: 0 };
}

function graph(): LayoutGraph {
  return {
    id: "routing", revision: 0, direction: "LR", width: 500, height: 300,
    horizontalGap: 80, verticalGap: 80, containerPadding: 40,
    nodes: [node("source", 0, 100), node("blocker", 200, 80, 100, 100), node("target", 400, 100)],
    containers: [], primaryBackbone: [],
    edges: [{
      id: "edge", kind: "request", sourceId: "source", targetId: "target",
      directed: true, points: [], routeLocked: false, routingPriority: 50,
    }],
    metadata: { engine: "elk", seed: 1, layoutStrategy: "generic" },
  };
}

describe("routeLayoutGraph", () => {
  it("corrects an inferred forward-call feedback channel without crossing either endpoint body", () => {
    const input = graph();
    input.direction = "TD";
    input.metadata.layoutStrategy = "architecture";
    input.nodes = [node("source", 304, 524, 160, 64), node("target", 304, 800, 160, 64),
      node("blocker", -100, 650, 360, 64)];
    input.edges[0] = { ...input.edges[0], kind: "call", data: { relationRole: "call",
      compositionRole: "primary", channelIntent: "feedback" } };
    const result = routeLayoutGraph(input);
    expect(pathHitsObstacles(result.edges[0].points, input.nodes)).toBe(false);
    expect(result.edges[0].sourceId).toBe("source");
    expect(result.edges[0].targetId).toBe("target");
  });
  it("routes around an intervening node with an orthogonal path", () => {
    const result = routeLayoutGraph(graph(), { clearance: 10 });
    const points = result.edges[0].points;

    expect(points.length).toBeGreaterThanOrEqual(4);
    expect(pathHitsObstacles(points, [{ x: 190, y: 70, width: 120, height: 120 }])).toBe(false);
  });

  it("separates parallel edges", () => {
    const input = graph();
    input.nodes = [node("source", 0, 100), node("target", 400, 100)];
    input.edges.push({ ...input.edges[0], id: "edge-2" });

    const result = routeLayoutGraph(input);

    expect(result.edges[0].points).not.toEqual(result.edges[1].points);
  });

  it("does not overwrite a manually locked route", () => {
    const input = graph();
    const manual = [{ x: 100, y: 130 }, { x: 150, y: 130 }, { x: 150, y: 40 }, { x: 400, y: 40 }];
    input.edges[0] = { ...input.edges[0], points: manual, routeLocked: true };

    expect(routeLayoutGraph(input).edges[0].points).toEqual(manual);
  });

  it("reserves a lower-priority locked label before placing generated labels", () => {
    const input = graph();
    input.nodes = [node("source", 0, 100), node("target", 400, 100)];
    const manual = { ...input.edges[0], id: "manual", routingPriority: 0, routeLocked: true,
      points: [{ x: 100, y: 130 }, { x: 400, y: 130 }],
      label: "manual", labelBounds: { x: 220, y: 120, width: 60, height: 20 } };
    input.edges = [{ ...input.edges[0], label: "request" }, manual];
    const before = structuredClone(input);
    const result = routeLayoutGraph(input);
    expect(result.edges[1]).toBe(manual);
    expect(overlaps(result.edges[0].labelBounds!, manual.labelBounds)).toBe(false);
    expect(input).toEqual(before);
  });

  it("routes edges connected directly to a container", () => {
    const input = graph();
    input.nodes = [node("source", 0, 100)];
    input.containers = [{
      id: "system", kind: "boundary", label: "目标系统", x: 300, y: 40,
      width: 180, height: 180, titleHeight: 40, positionLocked: false, order: 0,
    }];
    input.edges = [{ ...input.edges[0], targetId: "system" }];

    expect(routeLayoutGraph(input).edges[0].points.length).toBeGreaterThanOrEqual(2);
  });

  it("honors an explicitly selected port side", () => {
    const input = graph();
    input.nodes = [
      { ...node("source", 0, 100), ports: [{ id: "out", role: "output", side: "bottom" }] },
      node("target", 400, 100),
    ];
    input.edges = [{ ...input.edges[0], sourcePortId: "out" }];

    const firstPoint = routeLayoutGraph(input).edges[0].points[0];
    expect(firstPoint.y).toBe(160);
  });

  it("prefers a channel that does not cross an earlier route", () => {
    const occupied = [[{ x: 50, y: -20 }, { x: 50, y: 60 }]];
    const path = findOrthogonalPath(
      { x: 0, y: 0 },
      { x: 100, y: 100 },
      [],
      occupied,
      { crossingPenalty: 500 },
    );

    expect(path).toEqual([{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 100, y: 100 }]);
  });

  it("routes higher-priority edges first while preserving document edge order", () => {
    const input = graph();
    input.nodes = [node("source", 0, 100), node("target", 400, 100)];
    input.edges = [
      { ...input.edges[0], id: "low", routingPriority: 10 },
      { ...input.edges[0], id: "high", routingPriority: 200 },
    ];

    const result = routeLayoutGraph(input);

    expect(result.edges.map((edge) => edge.id)).toEqual(["low", "high"]);
    expect(result.edges.every((edge) => edge.points.length >= 2)).toBe(true);
  });

  it("compares outer channels when a node-safe shortcut crosses occupied edges", () => {
    const occupied = [[{ x: 50, y: -100 }, { x: 50, y: 100 }]];
    const path = findOrthogonalPath({ x: 0, y: 0 }, { x: 100, y: 0 }, [], occupied, { crossingPenalty: 1000 });
    expect(path.some((point) => Math.abs(point.y) > 100)).toBe(true);
    expect(path[0]).toEqual({ x: 0, y: 0 });
    expect(path.at(-1)).toEqual({ x: 100, y: 0 });
  });

  it("returns a safe simple candidate when grid search is budgeted out", () => {
    const obstacles = [{ x: 40, y: -20, width: 20, height: 40 }];
    const occupied = [[{ x: 80, y: -50 }, { x: 80, y: 50 }]];
    const path = findOrthogonalPath({ x: 0, y: 0 }, { x: 100, y: 0 }, obstacles, occupied,
      { maxGridExpansions: 0, maxGridPoints: 0 });
    expect(pathHitsObstacles(path, obstacles)).toBe(false);
    expect(path.length).toBeGreaterThanOrEqual(4);
  });

  it("keeps edge labels clear of their endpoint nodes", () => {
    const input = graph();
    input.nodes = [node("source", 0, 100), node("target", 180, 100)];
    input.edges = [{ ...input.edges[0], sourceId: "source", targetId: "target", label: "deploy" }];

    const label = routeLayoutGraph(input).edges[0].labelBounds!;

    expect(overlaps(label, input.nodes[0])).toBe(false);
    expect(overlaps(label, input.nodes[1])).toBe(false);
  });

  it("sends feedback relations through an outer channel", () => {
    const input = graph();
    input.nodes = [node("target", 0, 100), node("source", 400, 100)];
    input.edges = [{
      ...input.edges[0],
      sourceId: "source",
      targetId: "target",
      data: { channelIntent: "feedback" },
    }];

    const points = routeLayoutGraph(input, { feedbackMargin: 60 }).edges[0].points;

    expect(Math.min(...points.map((point) => point.y))).toBe(40);
    expect(points[0].y).toBe(100);
    expect(points.at(-1)?.y).toBe(100);
  });

  it("separates cross-module edges by module pair instead of node pair", () => {
    const input = graph();
    input.containers = [
      { id: "left", kind: "zone", label: "Left", x: 0, y: 0, width: 180, height: 260, titleHeight: 40, positionLocked: false, order: 0 },
      { id: "right", kind: "zone", label: "Right", x: 400, y: 0, width: 180, height: 260, titleHeight: 40, positionLocked: false, order: 1 },
    ];
    input.nodes = [
      { ...node("a", 40, 70), parentId: "left" },
      { ...node("b", 40, 160), parentId: "left" },
      { ...node("c", 440, 70), parentId: "right" },
      { ...node("d", 440, 160), parentId: "right" },
    ];
    input.edges = [
      { ...input.edges[0], id: "one", sourceId: "a", targetId: "c", data: { channelIntent: "cross-module" } },
      { ...input.edges[0], id: "two", sourceId: "b", targetId: "d", data: { channelIntent: "cross-module" } },
    ];

    const result = routeLayoutGraph(input, { parallelSpacing: 16 });

    expect(result.edges[0].points[0].y).not.toBe(result.edges[1].points[0].y);
    expect(result.edges[0].points).not.toEqual(result.edges[1].points);
  });

  it("uses facing vertical ports for a strongly vertical auxiliary cross-module relation", () => {
    const input = graph();
    input.nodes = [node("source", 0, 0), node("target", 120, 360)];
    input.edges = [{ ...input.edges[0], sourceId: "source", targetId: "target",
      data: { channelIntent: "cross-module", compositionRole: "auxiliary" } }];
    const points = routeLayoutGraph(input).edges[0].points;
    expect(points[0].y).toBe(input.nodes[0].y + input.nodes[0].height);
    expect(points.at(-1)?.y).toBe(input.nodes[1].y);
  });

  it("places multiple feedback relations on separate outer lanes", () => {
    const input = graph();
    input.nodes = [
      node("left-a", 0, 100), node("left-b", 0, 220),
      node("right-a", 400, 100), node("right-b", 400, 220),
    ];
    input.edges = [
      { ...input.edges[0], id: "feedback-a", sourceId: "right-a", targetId: "left-a", data: { channelIntent: "feedback" } },
      { ...input.edges[0], id: "feedback-b", sourceId: "right-b", targetId: "left-b", data: { channelIntent: "feedback" } },
    ];

    const result = routeLayoutGraph(input, { feedbackMargin: 40, parallelSpacing: 20 });
    const lanes = result.edges.map((edge) => Math.min(...edge.points.map((point) => point.y)));

    expect(lanes).toEqual([60, 40]);
  });

});

function overlaps(
  left: { x: number; y: number; width: number; height: number },
  right: { x: number; y: number; width: number; height: number },
): boolean {
  return left.x < right.x + right.width && left.x + left.width > right.x
    && left.y < right.y + right.height && left.y + left.height > right.y;
}
