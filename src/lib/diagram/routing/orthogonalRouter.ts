import type { LayoutEdge, LayoutGraph, LayoutPoint } from "../layout/types";
import { buildModuleObstacles, buildRoutingObstacles } from "./obstacles";
import { chooseEdgeEndpoints, type PortSide } from "./ports";
import { placeEdgeLabel } from "./labels";
import { packCollidingEdgeLabels } from "./labelPacking";
import { moduleInterfaceSides } from "./moduleInterfaces";
import {
  isOrthogonalPath,
  manhattanDistance,
  pathHitsObstacles,
  pointInsideRect,
  segmentHitsRect,
  simplifyOrthogonalPath,
  type RoutingRect,
} from "./geometry";
import type { RoutingOptions } from "./types";
import { profileRouting, routingCall, type RoutingCallProfile } from "./profile";
import { createConflictCosts, pathCost, pathConflictCost, segmentsProperlyCross, type ConflictCosts } from "./conflictCosts";
import { treePortSides } from "../layout/treeLayout";
import { hubSpokePortSides } from "../layout/hubSpokeLayout";
import { timeLanePortSides } from "./timeLanePorts";
import { partitionSearchLimit, timeLaneAnchors, timeLaneSideVariants } from "./timeLaneEndpoints";
import { approachAnchors, attachApproach, separatedEndpointApproach, followsEndpointApproach, orientPairedEndpoints, pairedArchitectureRelations, type EndpointApproach } from "./endpointApproach";

const BEND_PENALTY = 24;

export function routeLayoutGraph(graph: LayoutGraph, options: RoutingOptions = {},
  receive?: (rows: RoutingCallProfile[]) => void,
): LayoutGraph {
  return profileRouting(() => routeLayoutGraphCore(graph, options), receive);
}

function routeLayoutGraphCore(graph: LayoutGraph, options: RoutingOptions): LayoutGraph {
  const endpointDirection = graph.metadata.moduleLayout ? "TD" : graph.direction;
  const clearance = options.clearance ?? 12;
  const parallelSpacing = options.parallelSpacing ?? 12;
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const connectable = new Map([...graph.nodes, ...graph.containers].map((element) => [element.id, element]));
  const parallelIndexes = assignParallelIndexes(graph);
  const feedbackLanes = assignFeedbackLanes(graph.edges);
  const pairedRelations = pairedArchitectureRelations(graph);
  const routedById = new Map<string, LayoutEdge>();
  const occupiedPaths: LayoutPoint[][] = [];
  const labelObstacles: RoutingRect[] = graph.edges.flatMap(edge =>
    edge.routeLocked && edge.points.length >= 2 && edge.labelBounds ? [edge.labelBounds] : []);
  const labelGeometryObstacles = buildRoutingObstacles(graph, new Set(), 4);
  const orderedEdges = [...graph.edges].sort((left, right) =>
    right.routingPriority - left.routingPriority || left.id.localeCompare(right.id));
  const defaultTreeSides = graph.metadata.engineVersion === "tidy-tree-1" ? treePortSides(graph.direction) : undefined;
  for (const edge of orderedEdges) {
    if (edge.routeLocked && edge.points.length >= 2) {
      routedById.set(edge.id, edge);
      occupiedPaths.push(edge.points);
      continue;
    }
    const source = connectable.get(edge.sourceId);
    const target = connectable.get(edge.targetId);
    if (!source || !target) {
      routedById.set(edge.id, { ...edge, points: [] });
      continue;
    }
    const treeSides = defaultTreeSides ?? hubSpokePortSides(graph, source, target);
    const slot = parallelIndexes.get(edge.id);
    const offset = (slot?.index ?? 0) * parallelSpacing;
    const lanePadding = pairedRelations.has(edge.id) && edge.data?.channelIntent === "cross-module"
      ? (slot?.lane ?? 0) * parallelSpacing : 0;
    const feedbackSide = edge.data?.channelIntent === "feedback"
      ? graph.direction === "LR" || graph.direction === "RL" ? "top" : "left"
      : undefined;
    const crossModuleSides = moduleInterfaceSides(graph, edge) ?? auxiliaryCrossModuleSides(source, target, edge);
    const timeSides = timeLanePortSides(graph, source, target);
    let endpoints = timeLaneAnchors(graph, chooseEdgeEndpoints(
      source,
      target,
      endpointDirection,
      offset,
      explicitPortSide(nodes.get(edge.sourceId), edge.sourcePortId) ?? timeSides?.source ?? treeSides?.source ?? feedbackSide ?? crossModuleSides?.source,
      explicitPortSide(nodes.get(edge.targetId), edge.targetPortId) ?? timeSides?.target ?? treeSides?.target ?? feedbackSide ?? crossModuleSides?.target,
    ), source, target);
    if (pairedRelations.has(edge.id)) endpoints = orientPairedEndpoints(endpoints, target, offset);
    const obstacles = edgeObstacles(graph, edge, source.id, target.id, clearance, lanePadding);
    const approach = separatedEndpointApproach(source, target, endpoints, clearance + lanePadding);
    const preferred = normalizePreferredPath(edge.points, endpoints.start, endpoints.end);
    // Sibling tree relations intentionally share a short parent trunk. Treating
    // that trunk as a conflict reroutes one arrow tangentially along a child rim.
    // Keep all obstacle, crossing, label and quality checks unchanged.
    const routeConflicts = treeSides ? [...routedById.values()]
      .filter(other => other.sourceId !== edge.sourceId).map(other => other.points) : occupiedPaths;
    const feedback = edge.data?.channelIntent === "feedback"
      ? feedbackPath(
        graph,
        endpoints.start,
        endpoints.end,
        (options.feedbackMargin ?? 48) + (feedbackLanes.get(edge.id) ?? 0) * parallelSpacing,
        approach,
      )
      : undefined;
    const candidate = feedback
      && isSafePath(feedback, obstacles)
      && (!approach || followsEndpointApproach(feedback, approach))
      ? feedback
      : preferred
      && isSafePath(preferred, obstacles)
      && (!approach || followsEndpointApproach(preferred, approach))
      && pathConflictCost(preferred, routeConflicts, options) === 0
      ? preferred
      : findOrthogonalPath(endpoints.start, endpoints.end, obstacles, routeConflicts, options, approach);
    // A forward primary call can be misclassified as feedback when ranking a
    // graph containing request/return cycles. Correct its invalid side-channel
    // without rewriting real feedback/return routes or valid generated paths.
    const inferredCallFeedback = graph.metadata.layoutStrategy === "architecture"
      && edge.data?.channelIntent === "feedback" && edge.data?.compositionRole === "primary"
      && edge.data?.relationRole === "call";
    const endpointBodies = inferredCallFeedback || timeSides
      ? graph.nodes.filter(node => node.id === source.id || node.id === target.id) : [];
    const natural = timeLaneAnchors(graph, chooseEdgeEndpoints(source, target, endpointDirection, offset,
      explicitPortSide(nodes.get(edge.sourceId), edge.sourcePortId) ?? timeSides?.source ?? treeSides?.source,
      explicitPortSide(nodes.get(edge.targetId), edge.targetPortId) ?? timeSides?.target ?? treeSides?.target), source, target);
    const points = repairEndpointPenetration(candidate, endpoints, natural, obstacles, endpointBodies, routeConflicts, options, source, target);
    const labelBounds = placeEdgeLabel(edge.label, points, [...labelGeometryObstacles, ...labelObstacles], edge.labelMeasurement);
    const routed = { ...edge, points, labelBounds };
    routedById.set(edge.id, routed);
    occupiedPaths.push(points);
    if (labelBounds) labelObstacles.push(labelBounds);
  }
  const routed = graph.edges.map((edge) => routedById.get(edge.id)!);
  const improved = improveRouteCrossings(
    graph,
    routed,
    connectable,
    nodes,
    parallelIndexes,
    pairedRelations,
    options,
  );
  return { ...graph, edges: packCollidingEdgeLabels(improved, labelGeometryObstacles) };
}

export function findOrthogonalPath(
  start: LayoutPoint,
  end: LayoutPoint,
  obstacles: RoutingRect[],
  occupiedPaths: LayoutPoint[][] = [],
  options: RoutingOptions = {},
  approach?: EndpointApproach,
): LayoutPoint[] {
  if (approach) {
    const anchors = approachAnchors(start, end, approach, obstacles);
    return attachApproach(start, end, findOrthogonalPath(anchors.start, anchors.end,
      [...obstacles, ...anchors.obstacles], occupiedPaths, options));
  }
  const costs = createConflictCosts(occupiedPaths, options);
  const simple = simpleCandidates(start, end, obstacles, occupiedPaths, options, costs);
  if (simple && (options.conflictGridSearch === false || costs.path(simple) === 0)) return simple;
  const routed = searchChannelGrid(start, end, obstacles, occupiedPaths, options, costs);
  if (simple && (!routed || costs.candidate(simple) <= costs.candidate(routed))) return simple;
  return routed || simplifyOrthogonalPath([start, { x: end.x, y: start.y }, end]);
}

function repairEndpointPenetration(
  original: LayoutPoint[], preferred: ReturnType<typeof chooseEdgeEndpoints>,
  natural: ReturnType<typeof chooseEdgeEndpoints>, obstacles: RoutingRect[], bodies: RoutingRect[],
  occupied: LayoutPoint[][], options: RoutingOptions, source: RoutingRect, target: RoutingRect,
): LayoutPoint[] {
  if (!pathHitsObstacles(original, bodies)) return original;
  // Correct only invalid generated paths. Endpoint bodies are uninflated so
  // boundary ports remain reachable. Explicit user ports remain authoritative.
  const safeObstacles = [...obstacles, ...bodies];
  const candidates = [natural, preferred].map(ports =>
    findOrthogonalPath(ports.start, ports.end, safeObstacles, occupied, options,
      separatedEndpointApproach(source, target, ports, options.clearance ?? 12)))
    .filter(path => isSafePath(path, safeObstacles));
  return candidates.sort((a, b) => pathCost(a) + pathConflictCost(a, occupied, options)
    - pathCost(b) - pathConflictCost(b, occupied, options))[0] ?? original;
}

const simpleCandidates = routingCall("simpleCandidates", function (
  start: LayoutPoint,
  end: LayoutPoint,
  obstacles: RoutingRect[],
  occupiedPaths: LayoutPoint[][],
  options: RoutingOptions,
  costs: ConflictCosts,
): LayoutPoint[] | null {
  const candidates: LayoutPoint[][] = [
    [start, { x: end.x, y: start.y }, end],
    [start, { x: start.x, y: end.y }, end],
  ];
  const channels = outerChannels(start, end, obstacles, occupiedPaths, options);
  for (const y of channels.ys) candidates.push([start, { x: start.x, y }, { x: end.x, y }, end]);
  for (const x of channels.xs) candidates.push([start, { x, y: start.y }, { x, y: end.y }, end]);
  for (const obstacle of obstacles) {
    for (const x of [obstacle.x, obstacle.x + obstacle.width]) {
      candidates.push([start, { x, y: start.y }, { x, y: end.y }, end]);
    }
    for (const y of [obstacle.y, obstacle.y + obstacle.height]) {
      candidates.push([start, { x: start.x, y }, { x: end.x, y }, end]);
    }
  }
  return candidates
    .map(simplifyOrthogonalPath)
    .filter((path) => isSafePath(path, obstacles))
    .map((path) => ({ path, cost: costs.candidate(path) }))
    // Stable sort retains original candidate order for equal costs.
    .sort((left, right) => left.cost - right.cost)[0]?.path || null;
});

const searchChannelGrid = routingCall("searchChannelGrid", function (
  start: LayoutPoint,
  end: LayoutPoint,
  obstacles: RoutingRect[],
  occupiedPaths: LayoutPoint[][],
  options: RoutingOptions,
  costs: ConflictCosts,
): LayoutPoint[] | null {
  const channels = outerChannels(start, end, obstacles, occupiedPaths, options);
  const xs = uniqueSorted([start.x, end.x, ...channels.xs, ...obstacles.flatMap((rect) => [rect.x, rect.x + rect.width])]);
  const ys = uniqueSorted([start.y, end.y, ...channels.ys, ...obstacles.flatMap((rect) => [rect.y, rect.y + rect.height])]);
  if (xs.length * ys.length > (options.maxGridPoints ?? 10_000)) return null;
  const points = new Map<string, LayoutPoint>();
  for (const x of xs) for (const y of ys) {
    const point = { x, y };
    if (!obstacles.some((obstacle) => pointInsideRect(point, obstacle))) points.set(pointKey(point), point);
  }

  const queue: SearchState[] = [{ point: start, direction: "start", cost: 0, score: manhattanDistance(start, end) }];
  const best = new Map<string, number>([[stateKey(start, "start"), 0]]);
  const parents = new Map<string, string>();
  let expansions = 0;
  while (queue.length && expansions < (options.maxGridExpansions ?? 2_000)) {
    queue.sort((left, right) => left.score - right.score || left.cost - right.cost);
    const current = queue.shift()!;
    if (current.cost > (best.get(stateKey(current.point, current.direction)) ?? Infinity)) continue;
    expansions += 1;
    if (current.point.x === end.x && current.point.y === end.y) return reconstruct(current, parents);
    for (const neighbor of neighbors(current.point, xs, ys, points)) {
      if (obstacles.some((obstacle) => segmentHitsRect(current.point, neighbor.point, obstacle))) continue;
      const bend = current.direction !== "start" && current.direction !== neighbor.direction ? BEND_PENALTY : 0;
      const conflict = costs.segment(current.point, neighbor.point);
      const cost = current.cost + manhattanDistance(current.point, neighbor.point) + bend + conflict;
      const key = stateKey(neighbor.point, neighbor.direction);
      if (cost >= (best.get(key) ?? Number.POSITIVE_INFINITY)) continue;
      best.set(key, cost);
      parents.set(key, stateKey(current.point, current.direction));
      queue.push({ ...neighbor, cost, score: cost + manhattanDistance(neighbor.point, end) });
    }
  }
  return null;
});

const outerChannels = routingCall("outerChannels", function (
  start: LayoutPoint, end: LayoutPoint, obstacles: RoutingRect[],
  occupiedPaths: LayoutPoint[][], options: RoutingOptions,
) {
  if (!occupiedPaths.length || options.conflictGridSearch === false) return { xs: [], ys: [] };
  const margin = Math.max(1, options.channelMargin ?? options.parallelSpacing ?? 12);
  const points = [start, end, ...occupiedPaths.flat(), ...obstacles.flatMap((rect) => [
    { x: rect.x, y: rect.y }, { x: rect.x + rect.width, y: rect.y + rect.height },
  ])];
  return {
    xs: [Math.min(...points.map((point) => point.x)) - margin, Math.max(...points.map((point) => point.x)) + margin],
    ys: [Math.min(...points.map((point) => point.y)) - margin, Math.max(...points.map((point) => point.y)) + margin],
  };
});

type TravelDirection = "horizontal" | "vertical" | "start";
interface SearchState { point: LayoutPoint; direction: TravelDirection; cost: number; score: number }

function neighbors(
  point: LayoutPoint,
  xs: number[],
  ys: number[],
  available: Map<string, LayoutPoint>,
): Pick<SearchState, "point" | "direction">[] {
  const xIndex = xs.indexOf(point.x);
  const yIndex = ys.indexOf(point.y);
  const candidates = [
    { point: { x: xs[xIndex - 1], y: point.y }, direction: "horizontal" as const },
    { point: { x: xs[xIndex + 1], y: point.y }, direction: "horizontal" as const },
    { point: { x: point.x, y: ys[yIndex - 1] }, direction: "vertical" as const },
    { point: { x: point.x, y: ys[yIndex + 1] }, direction: "vertical" as const },
  ];
  return candidates.filter((candidate) => Number.isFinite(candidate.point.x) && Number.isFinite(candidate.point.y) &&
    available.has(pointKey(candidate.point)));
}

function reconstruct(endState: SearchState, parents: Map<string, string>): LayoutPoint[] {
  const points = [endState.point];
  let key = stateKey(endState.point, endState.direction);
  while (parents.has(key)) {
    key = parents.get(key)!;
    const [coordinates] = key.split("|");
    const [x, y] = coordinates.split(",").map(Number);
    points.push({ x, y });
  }
  return simplifyOrthogonalPath(points.reverse());
}

function normalizePreferredPath(
  points: LayoutPoint[],
  start: LayoutPoint,
  end: LayoutPoint,
): LayoutPoint[] | null {
  if (!isOrthogonalPath(points)) return null;
  const internal = points.slice(1, -1);
  const candidate = simplifyOrthogonalPath([start, ...internal, end]);
  return isOrthogonalPath(candidate) ? candidate : null;
}

const isSafePath = routingCall("isSafePath", function (points: LayoutPoint[], obstacles: RoutingRect[]): boolean {
  return isOrthogonalPath(points) && !pathHitsObstacles(points, obstacles);
});

interface ParallelSlot { index: number; lane: number }
function assignParallelIndexes(graph: LayoutGraph): Map<string, ParallelSlot> {
  const groups = new Map<string, LayoutEdge[]>();
  for (const edge of graph.edges) {
    const sourceGroup = edge.data?.channelIntent === "cross-module"
      ? moduleId(graph, edge.sourceId) ?? edge.sourceId
      : edge.sourceId;
    const targetGroup = edge.data?.channelIntent === "cross-module"
      ? moduleId(graph, edge.targetId) ?? edge.targetId
      : edge.targetId;
    const key = [sourceGroup, targetGroup].sort().join("::");
    const group = groups.get(key) || [];
    group.push(edge);
    groups.set(key, group);
  }
  const result = new Map<string, ParallelSlot>();
  for (const group of groups.values()) {
    group.sort((left, right) => left.id.localeCompare(right.id));
    group.forEach((edge, index) => result.set(edge.id, { index: index - (group.length - 1) / 2, lane: index }));
  }
  return result;
}

function assignFeedbackLanes(edges: LayoutEdge[]): Map<string, number> {
  const result = new Map<string, number>();
  edges
    .filter((edge) => edge.data?.channelIntent === "feedback")
    .sort((left, right) => left.id.localeCompare(right.id))
    .forEach((edge, index) => result.set(edge.id, index));
  return result;
}

const improveRouteCrossings = routingCall("improveRouteCrossings", function (
  graph: LayoutGraph,
  input: LayoutEdge[],
  connectable: Map<string, LayoutGraph["nodes"][number] | LayoutGraph["containers"][number]>,
  nodes: Map<string, LayoutGraph["nodes"][number]>,
  parallelIndexes: Map<string, ParallelSlot>,
  pairedRelations: Set<string>,
  options: RoutingOptions,
): LayoutEdge[] {
  const endpointDirection = graph.metadata.moduleLayout ? "TD" : graph.direction;
  const maxPasses = options.maxCrossingPasses ?? 4;
  const edgeLimit = options.crossingRepairEdgeLimit ?? 120;
  if (input.length > edgeLimit) return input;
  const clearance = options.clearance ?? 12;
  const parallelSpacing = options.parallelSpacing ?? 12;
  let edges = input;
  let portSearches = 0;
  for (let pass = 0; pass < maxPasses; pass += 1) {
    const pairs = crossingPairs(edges);
    if (!pairs.length) break;
    let changed = false;
    for (const [pairIndex, [firstId, secondId]] of pairs.entries()) {
      const edgeById = new Map(edges.map((edge) => [edge.id, edge]));
      const first = edgeById.get(firstId)!;
      const second = edgeById.get(secondId)!;
      if (!pathsCross(first.points, second.points)) continue;
      const preferred = chooseRerouteEdge(first, second);
      if (!preferred) continue;
      const alternate = preferred.id === first.id ? second : first;
      let best: { replacement: LayoutEdge; reduction: number; cost: number } | undefined;
      // Either route can be responsible for a crossing; try both without moving locked edges.
      const candidates = options.crossingRepairAlternates === false ? [preferred] : [preferred, alternate];
      const portLimit = options.maxCrossingPortSearches ?? 16;
      const pairLimit = graph.metadata.engineVersion === "time-lanes-1"
        ? partitionSearchLimit(portSearches, portLimit, pairs.length - pairIndex) : portLimit;
      for (const [victimIndex, victim] of candidates.entries()) {
        if (victim.routeLocked) continue;
        const source = connectable.get(victim.sourceId);
        const target = connectable.get(victim.targetId);
        if (!source || !target) continue;
        const others = edges.filter((edge) => edge.id !== victim.id && edge.points.length >= 2);
        const occupiedPaths = others.map((edge) => edge.points);
        const crossModuleSides = moduleInterfaceSides(graph, victim) ?? auxiliaryCrossModuleSides(source, target, victim);
        const timeSides = timeLanePortSides(graph, source, target);
        const endpoints = timeLaneAnchors(graph, chooseEdgeEndpoints(
          source, target, endpointDirection, (parallelIndexes.get(victim.id)?.index ?? 0) * parallelSpacing,
          explicitPortSide(nodes.get(victim.sourceId), victim.sourcePortId) ?? timeSides?.source ?? crossModuleSides?.source,
          explicitPortSide(nodes.get(victim.targetId), victim.targetPortId) ?? timeSides?.target ?? crossModuleSides?.target,
        ), source, target);
        const lanePadding = pairedRelations.has(victim.id) && victim.data?.channelIntent === "cross-module"
          ? (parallelIndexes.get(victim.id)?.lane ?? 0) * parallelSpacing : 0;
        const obstacles = edgeObstacles(graph, victim, source.id, target.id, clearance, lanePadding);
        const variants = [endpoints];
        const victimLimit = graph.metadata.engineVersion === "time-lanes-1"
          ? partitionSearchLimit(portSearches, pairLimit, candidates.length - victimIndex, true) : portLimit;
        if (options.crossingRepairPortVariants !== false) {
          const sides: PortSide[] = graph.direction === "LR" || graph.direction === "RL"
            ? ["top", "bottom"] : ["left", "right"];
          const sourcePort = explicitPortSide(nodes.get(victim.sourceId), victim.sourcePortId);
          const targetPort = explicitPortSide(nodes.get(victim.targetId), victim.targetPortId);
          const pairs = timeLaneSideVariants(graph, endpoints) ?? sides.map(side => [side, side] as [PortSide, PortSide]);
          for (const [sourceSide, targetSide] of pairs) variants.push(timeLaneAnchors(graph, chooseEdgeEndpoints(
            source, target, endpointDirection, (parallelIndexes.get(victim.id)?.index ?? 0) * parallelSpacing,
            sourcePort ?? sourceSide, targetPort ?? targetSide,
          ), source, target));
        }
        for (const [variantIndex, rawVariant] of variants.entries()) {
          const variant = pairedRelations.has(victim.id) ? orientPairedEndpoints(rawVariant, target,
            (parallelIndexes.get(victim.id)?.index ?? 0) * parallelSpacing) : rawVariant;
          if (variantIndex > 0) {
            if (portSearches >= victimLimit) break;
            portSearches += 1;
          }
          const endpointBodies = graph.nodes.filter(node => node.id === source.id || node.id === target.id);
          const approach = separatedEndpointApproach(source, target, variant, clearance + lanePadding);
          const points = findOrthogonalPath(variant.start, variant.end, obstacles, occupiedPaths, options, approach);
          // A lower crossing count is not a valid improvement if the new
          // route cuts through either endpoint's body or its node text.
          if (!isSafePath(points, [...obstacles, ...endpointBodies])
            || approach && !followsEndpointApproach(points, approach)) continue;
          const reduction = pathCrossingCount(victim.points, occupiedPaths) - pathCrossingCount(points, occupiedPaths);
          // In a temporal grid the other edge may need a short detour to clear
          // a dependency corridor. Do not reject it solely for extra bends;
          // the existing full compile score still selects the routed variant.
          if (victim.id === alternate.id && points.length > victim.points.length
            && graph.metadata.engineVersion !== "time-lanes-1" && !graph.metadata.moduleLayout) continue;
          const cost = pathCost(points);
          if (reduction <= 0 || best && (reduction < best.reduction || reduction === best.reduction && cost >= best.cost)) continue;
          const labelObstacles = [
            ...buildRoutingObstacles(graph, new Set(), 4),
            ...others.flatMap((edge) => edge.labelBounds ? [edge.labelBounds] : []),
          ];
          best = { replacement: { ...victim, points, labelBounds: placeEdgeLabel(victim.label, points, labelObstacles, victim.labelMeasurement) },
            reduction, cost };
        }
      }
      if (!best) continue;
      edges = edges.map((edge) => edge.id === best.replacement.id ? best.replacement : edge);
      changed = true;
    }
    if (!changed) break;
  }
  return edges;
});

function crossingPairs(edges: LayoutEdge[]): [string, string][] {
  const pairs: [string, string][] = [];
  for (let index = 0; index < edges.length; index += 1) {
    const first = edges[index];
    for (const second of edges.slice(index + 1)) {
      if (pathsCross(first.points, second.points)) pairs.push([first.id, second.id]);
    }
  }
  return pairs;
}

function chooseRerouteEdge(first: LayoutEdge, second: LayoutEdge): LayoutEdge | undefined {
  if (first.routeLocked && second.routeLocked) return undefined;
  if (first.routeLocked) return second;
  if (second.routeLocked) return first;
  if (first.routingPriority !== second.routingPriority) {
    return first.routingPriority < second.routingPriority ? first : second;
  }
  return first.id.localeCompare(second.id) > 0 ? first : second;
}

function pathCrossingCount(points: LayoutPoint[], occupiedPaths: LayoutPoint[][]): number {
  return occupiedPaths.reduce((sum, occupied) => sum + (pathsCross(points, occupied) ? 1 : 0), 0);
}

const pathsCross = routingCall("pathsCross", function (first: LayoutPoint[], second: LayoutPoint[]): boolean {
  return first.slice(0, -1).some((start, firstIndex) =>
    second.slice(0, -1).some((otherStart, secondIndex) =>
      segmentsProperlyCross(start, first[firstIndex + 1], otherStart, second[secondIndex + 1])));
});

const edgeObstacles = routingCall("edgeObstacles", function (
  graph: LayoutGraph,
  edge: LayoutEdge,
  sourceId: string,
  targetId: string,
  clearance: number,
  titleLanePadding: number = 0,
): RoutingRect[] {
  const obstacles = buildRoutingObstacles(graph, new Set([sourceId, targetId]), clearance, titleLanePadding);
  // Time columns express chronology, not solid deployment/trust boundaries.
  // Their empty cells can carry dependencies; nodes and headers remain obstacles.
  if (edge.data?.channelIntent !== "cross-module" || graph.metadata.engineVersion === "time-lanes-1") return obstacles;
  const endpointModules = [
    moduleId(graph, sourceId),
    moduleId(graph, targetId),
  ].filter((id): id is string => Boolean(id));
  const moduleIds = new Set(endpointModules.flatMap((id) => moduleAncestors(graph, id)));
  return [...obstacles, ...buildModuleObstacles(graph, moduleIds, clearance)];
});

function feedbackPath(
  graph: LayoutGraph,
  start: LayoutPoint,
  end: LayoutPoint,
  margin: number,
  approach?: EndpointApproach,
): LayoutPoint[] {
  const elements = [...graph.nodes, ...graph.containers];
  const minX = Math.min(...elements.map((item) => item.x), start.x, end.x);
  const minY = Math.min(...elements.map((item) => item.y), start.y, end.y);
  const anchors = approach ? approachAnchors(start, end, approach, []) : { start, end };
  if (graph.direction === "LR" || graph.direction === "RL") {
    const maxX = Math.max(...elements.map((item) => item.x + item.width), start.x, end.x);
    const channelY = minY - margin;
    return attachApproach(start, end, [
      anchors.start,
      { x: maxX + margin, y: anchors.start.y },
      { x: maxX + margin, y: channelY },
      { x: minX - margin, y: channelY },
      { x: minX - margin, y: anchors.end.y },
      anchors.end,
    ]);
  }
  const channelX = minX - margin;
  return attachApproach(start, end, [anchors.start, { x: channelX, y: anchors.start.y },
    { x: channelX, y: anchors.end.y }, anchors.end]);
}

function moduleId(graph: LayoutGraph, elementId: string): string | undefined {
  if (graph.containers.some((container) => container.id === elementId)) return elementId;
  return graph.nodes.find((node) => node.id === elementId)?.parentId;
}

function moduleAncestors(graph: LayoutGraph, startId: string): string[] {
  const containers = new Map(graph.containers.map((container) => [container.id, container]));
  const result: string[] = [];
  let currentId: string | undefined = startId;
  while (currentId && result.length <= containers.size) {
    result.push(currentId);
    currentId = containers.get(currentId)?.parentId;
  }
  return result;
}

function explicitPortSide(
  node: LayoutGraph["nodes"][number] | undefined,
  portId: string | undefined,
): PortSide | undefined {
  const side = node?.ports.find((port) => port.id === portId)?.side;
  return side && side !== "auto" ? side : undefined;
}

function auxiliaryCrossModuleSides(
  source: { x: number; y: number; width: number; height: number },
  target: { x: number; y: number; width: number; height: number },
  edge: LayoutEdge,
): { source: PortSide; target: PortSide } | undefined {
  if (edge.data?.channelIntent !== "cross-module" || edge.data?.compositionRole !== "auxiliary") return undefined;
  const sourceCenter = { x: source.x + source.width / 2, y: source.y + source.height / 2 };
  const targetCenter = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
  const dx = Math.abs(targetCenter.x - sourceCenter.x);
  const dy = Math.abs(targetCenter.y - sourceCenter.y);
  if (dy <= dx * 1.15) return undefined;
  return targetCenter.y >= sourceCenter.y
    ? { source: "bottom", target: "top" }
    : { source: "top", target: "bottom" };
}

function uniqueSorted(values: number[]): number[] {
  return [...new Set(values)].sort((left, right) => left - right);
}

function pointKey(point: LayoutPoint): string {
  return `${point.x},${point.y}`;
}

function stateKey(point: LayoutPoint, direction: TravelDirection): string {
  return `${pointKey(point)}|${direction}`;
}
