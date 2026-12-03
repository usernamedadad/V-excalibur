import { describe, expect, it } from "vitest";
import { approachAnchors, attachApproach, endpointApproach, followsEndpointApproach, orientPairedEndpoints,
  pairedArchitectureRelations, separatedEndpointApproach } from "./endpointApproach";
import { chooseEdgeEndpoints } from "./ports";
import { findOrthogonalPath, routeLayoutGraph } from "./orthogonalRouter";
import { pathHitsObstacles } from "./geometry";
import type { LayoutGraph, LayoutNode } from "../layout/types";
import type { PortSide } from "./ports";

const source = { x: 0, y: 0, width: 100, height: 60 };
const target = { x: 180, y: 120, width: 100, height: 60 };

function node(id: string, rect: typeof source): LayoutNode {
  return { id, ...rect, kind: "service", label: id, sections: [], ports: [], positionLocked: false, order: 0 };
}
function example(): LayoutGraph {
  return { id: "ports", revision: 0, direction: "TD", width: 300, height: 200,
    horizontalGap: 80, verticalGap: 80, containerPadding: 40,
    nodes: [node("a", source), node("b", target)], containers: [], primaryBackbone: [],
    edges: [
      { id: "call", kind: "call", sourceId: "a", targetId: "b", directed: true,
        routeLocked: false, routingPriority: 200, points: [], data: { channelIntent: "local" } },
      { id: "return", kind: "return", sourceId: "b", targetId: "a", directed: true,
        routeLocked: false, routingPriority: 130, points: [], data: { responseTo: "call", channelIntent: "local" } },
    ], metadata: { engine: "elk", seed: 1, layoutStrategy: "architecture" } };
}

describe("explicit architecture pair endpoint approach", () => {
  it("routes ordinary region connections normally instead of along their borders", () => {
    const graph = example();
    graph.metadata.layoutStrategy = "generic";
    graph.edges = [{ ...graph.edges[0], targetId: "region", label: "belongs to" }];
    graph.nodes = [graph.nodes[0]];
    graph.containers = [{ id: "region", ...target, kind: "group", label: "region",
      titleHeight: 30, positionLocked: false, order: 0 }];
    const ports = chooseEdgeEndpoints(source, target, graph.direction);
    const approach = separatedEndpointApproach(source, target, ports, 12)!;
    const result = routeLayoutGraph(graph);
    expect(followsEndpointApproach(result.edges[0].points, approach)).toBe(true);
    expect(pathHitsObstacles(result.edges[0].points, [source, target])).toBe(false);
    expect(result.edges[0].label).toBe("belongs to");
    expect(result.edges[0].labelBounds).toBeDefined();
  });

  it("does not force containment or touching endpoints through outward channels", () => {
    const containing = { x: -10, y: -10, width: 200, height: 200 };
    const ports = chooseEdgeEndpoints(containing, source, "TD");
    expect(separatedEndpointApproach(containing, source, ports, 12)).toBeUndefined();
    expect(separatedEndpointApproach(source, { ...target, x: 100, y: 0 }, ports, 12)).toBeUndefined();
    const nearby = { ...target, x: 106, y: 0 };
    expect(separatedEndpointApproach(source, nearby, chooseEdgeEndpoints(source, nearby, "LR"), 12)?.clearance).toBe(3);
  });

  it.each(["left", "right", "top", "bottom"] as PortSide[])("preserves normal approach for explicit %s ports", side => {
    const ports = chooseEdgeEndpoints(source, target, "TD", 0, side, side);
    const approach = endpointApproach(source, target, ports, 12);
    const path = findOrthogonalPath(ports.start, ports.end, [], [], { conflictGridSearch: false }, approach);
    expect(followsEndpointApproach(path, approach)).toBe(true);
    expect(pathHitsObstacles(path, [source, target])).toBe(false);
  });

  it("distinguishes a tangent or backwards arrow from a normal port approach", () => {
    const ports = chooseEdgeEndpoints(source, target, "TD", 0, "right", "left");
    const approach = endpointApproach(source, target, ports, 12);
    expect(followsEndpointApproach([ports.start, { x: 100, y: 150 }, ports.end], approach)).toBe(false);
    expect(followsEndpointApproach([ports.start, { x: 80, y: 30 }, ports.end], approach)).toBe(false);
    expect(followsEndpointApproach([ports.start], approach)).toBe(false);
    expect(attachApproach(ports.start, ports.end, [{ x: 112, y: 30 }, { x: 112, y: 150 }]))
      .toEqual([ports.start, { x: 112, y: 30 }, { x: 112, y: 150 }, ports.end]);
  });

  it("fits an escape anchor into the actual free gap without relaxing obstacle clearance", () => {
    const ports = chooseEdgeEndpoints(source, target, "TD", 0, "right", "left");
    const approach = endpointApproach(source, target, ports, 12);
    const obstacles = [{ x: 160, y: 130, width: 12, height: 40 }];
    const anchors = approachAnchors(ports.start, ports.end, approach, obstacles);
    expect(anchors.start).toEqual({ x: 112, y: 30 });
    expect(anchors.end).toEqual({ x: 172, y: 150 });
    expect(obstacles).toEqual([{ x: 160, y: 130, width: 12, height: 40 }]);
  });

  it.each(["left", "right", "top", "bottom"] as PortSide[])("mirrors the far port order for same-face %s channels", side => {
    const ports = chooseEdgeEndpoints(source, target, "TD", 6, side, side);
    const oriented = orientPairedEndpoints(ports, target, 6);
    expect(oriented.start).toEqual(ports.start);
    expect(side === "left" || side === "right" ? oriented.end.y : oriented.end.x)
      .toBe(side === "left" || side === "right" ? target.y + target.height / 2 - 6 : target.x + target.width / 2 - 6);
    expect(ports).toEqual(chooseEdgeEndpoints(source, target, "TD", 6, side, side));
  });

  it("collects request IDs without revisiting or interpreting requests as returns", () => {
    const graph = example();
    delete graph.edges[0].data;
    graph.edges.reverse();
    expect([...pairedArchitectureRelations(graph)].sort()).toEqual(["call", "return"]);
    graph.edges[0].sourceId = "container";
    graph.edges[1].targetId = "container";
    expect(pairedArchitectureRelations(graph).size).toBe(0);
  });

  it("does not rewrite a locked return or mutate upstream geometry", () => {
    const graph = example();
    const manual = [{ x: 180, y: 140 }, { x: 140, y: 140 }, { x: 140, y: 20 }, { x: 100, y: 20 }];
    graph.edges[1] = { ...graph.edges[1], routeLocked: true, points: manual };
    const before = structuredClone(graph);
    const result = routeLayoutGraph(graph);
    expect(result.edges[1].points).toEqual(manual);
    expect(result.edges.map(edge => [edge.id, edge.sourceId, edge.targetId]))
      .toEqual(graph.edges.map(edge => [edge.id, edge.sourceId, edge.targetId]));
    expect(graph).toEqual(before);
  });

  it("does not infer pairing from labels or apply the strategy to other families", () => {
    const unpaired = example();
    delete unpaired.edges[1].data!.responseTo;
    unpaired.edges[1].label = "return result";
    const otherFamily = example();
    otherFamily.metadata.layoutStrategy = "flowchart";
    const legacy = routeLayoutGraph(unpaired).edges.map(edge => edge.points);
    expect(routeLayoutGraph(otherFamily).edges.map(edge => edge.points)).toEqual(legacy);
    const explicitFeedback = example();
    explicitFeedback.edges[1].data!.channelIntent = "feedback";
    const nonArchitectureFeedback = structuredClone(explicitFeedback);
    nonArchitectureFeedback.metadata.layoutStrategy = "flowchart";
    expect(routeLayoutGraph(explicitFeedback).edges.map(edge => edge.points))
      .toEqual(routeLayoutGraph(nonArchitectureFeedback).edges.map(edge => edge.points));
  });
});
