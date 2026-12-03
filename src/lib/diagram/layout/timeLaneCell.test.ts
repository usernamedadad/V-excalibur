import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { compileDiagramLayout } from "./compileLayout";
import { buildTimeLaneCell, placeTimeLaneCell } from "./timeLaneCell";
import { buildLayoutGraph } from "./buildLayoutGraph";
import { timeLanePortSides } from "../routing/timeLanePorts";
import { partitionSearchLimit, timeLaneAnchors } from "../routing/timeLaneEndpoints";
import { chooseEdgeEndpoints } from "../routing/ports";

function fixture(prefix: string, direction: "LR" | "RL" = "LR") {
  const doc = createDiagramDocument({ id: `${prefix}-parallel`, kind: "roadmap", direction });
  doc.semantic.containers = [0, 1].map(order => ({ id: `p${order}`, label: `Stage ${order}`, kind: "phase", data: { order } }));
  doc.semantic.nodes = [0, 1].flatMap(phase => [
    { id: `${phase}-goal`, kind: "goal", label: `${prefix} preparation`, parentId: `p${phase}`, data: { track: "work", order: 0 } },
    { id: `${phase}-a`, kind: "task", label: `${prefix} parallel task A`, parentId: `p${phase}`, data: { track: "work", order: 1 } },
    { id: `${phase}-b`, kind: "task", label: `${prefix} parallel task B`, parentId: `p${phase}`, data: { track: "work", order: 2 } },
    { id: `${phase}-release`, kind: "milestone", label: `${prefix} checkpoint`, parentId: `p${phase}`, data: { track: "work", order: 3 } },
  ]);
  doc.semantic.edges = [0, 1].flatMap(phase => [["goal", "a"], ["goal", "b"], ["a", "release"], ["b", "release"]]
    .map(([source, target], index) => ({ id: `p${phase}-e${index}`, kind: index < 2 ? "hierarchy" : "control",
      sourceId: `${phase}-${source}`, targetId: `${phase}-${target}`, directed: true })));
  doc.semantic.edges.push({ id: "depends", kind: "dependency", sourceId: "1-a", targetId: "0-b", directed: true });
  return doc;
}

describe("local parallel structure inside time tracks", () => {
  it.each([false, true])("aligns unequal-width rows at the reading edge (reverse: %s)", reverse => {
    const graph = buildLayoutGraph(fixture("alignment"));
    const nodes = graph.nodes.slice(0, 2);
    nodes[0].width = 100;
    nodes[1].width = 180;
    const cell = buildTimeLaneCell(nodes, [], 40);
    placeTimeLaneCell(cell, 20, 30, 260, 40, reverse);
    const anchors = nodes.map(node => reverse ? node.x + node.width : node.x);
    expect(anchors).toEqual(reverse ? [280, 280] : [20, 20]);
  });
  it("reserves candidate searches for later crossings within the unchanged total allowance", () => {
    const limits: number[] = [];
    let used = 0;
    for (let pair = 0; pair < 2; pair += 1) {
      const pairLimit = partitionSearchLimit(used, 16, 2 - pair);
      for (let victim = 0; victim < 2; victim += 1) {
        const limit = partitionSearchLimit(used, pairLimit, 2 - victim, true);
        limits.push(limit);
        used = limit;
      }
    }
    expect(limits).toEqual([4, 8, 12, 16]);
    expect(partitionSearchLimit(0, 0, 2)).toBe(0);
    expect(partitionSearchLimit(16, 16, 2)).toBe(16);
  });
  it.each(["software", "exhibition", "clinical"])("uses real fork/merge topology for %s, not object names", async domain => {
    const doc = fixture(domain);
    const source = structuredClone(doc.semantic);
    const { graph, report } = await compileDiagramLayout(doc, { preferWorker: false, timeLaneLayout: true });
    const a = graph.nodes.find(node => node.id === "0-a")!;
    const b = graph.nodes.find(node => node.id === "0-b")!;
    expect(a.y).toBe(b.y);
    expect(a.x + a.width).toBeLessThan(b.x);
    expect(graph.nodes.find(node => node.id === "0-release")!.y).toBeGreaterThan(a.y + a.height);
    expect(doc.semantic).toEqual(source);
    expect(report.metrics).toMatchObject({ nodeOverlapCount: 0, edgeThroughNodeCount: 0,
      invalidEndpointCount: 0, labelCollisionCount: 0, containerOverflowCount: 0, edgeCrossingCount: 0 });
    const again = await compileDiagramLayout(doc, { preferWorker: false, timeLaneLayout: true });
    expect(again.graph).toEqual(graph);
  });

  it("mirrors sibling order in RL without reversing dependencies", async () => {
    const doc = fixture("reversed", "RL");
    const { graph, report } = await compileDiagramLayout(doc, { preferWorker: false, timeLaneLayout: true });
    const a = graph.nodes.find(node => node.id === "0-a")!;
    const b = graph.nodes.find(node => node.id === "0-b")!;
    expect(a.x).toBeGreaterThan(b.x);
    expect(graph.edges.find(edge => edge.id === "depends")).toMatchObject({ sourceId: "1-a", targetId: "0-b" });
    expect(report.passed).toBe(true);
  });

  it.each(["cycle", "dependency-only", "incomplete"])("does not invent precedence for %s local structure", reason => {
    const doc = fixture("safe fallback");
    const graph = buildLayoutGraph(doc);
    const nodes = graph.nodes.filter(node => node.parentId === "p0");
    if (reason === "cycle") graph.edges.push({ ...graph.edges[0], id: "cycle", sourceId: "0-release", targetId: "0-goal" });
    if (reason === "dependency-only") graph.edges.forEach(edge => { edge.kind = "dependency"; });
    if (reason === "incomplete") graph.edges = graph.edges.filter(edge => edge.sourceId !== "0-b" && edge.targetId !== "0-b");
    const cell = buildTimeLaneCell(nodes, graph.edges, 40);
    expect(cell.rows.every(row => row.length === 1)).toBe(true);
    expect(cell.rows.flat().map(node => node.id)).toEqual(nodes.map(node => node.id));
    placeTimeLaneCell(cell, 10, 20, cell.width, 40, false);
    expect(nodes[1].y).toBeGreaterThan(nodes[0].y + nodes[0].height);
  });

  it("keeps vertical precedence ports and horizontal same-layer dependencies", async () => {
    const { graph } = await compileDiagramLayout(fixture("ports"), { preferWorker: false, timeLaneLayout: true });
    const a = graph.nodes.find(node => node.id === "0-a")!;
    const b = graph.nodes.find(node => node.id === "0-b")!;
    const goal = graph.nodes.find(node => node.id === "0-goal")!;
    expect(timeLanePortSides(graph, goal, a)).toEqual({ source: "bottom", target: "top" });
    expect(timeLanePortSides(graph, a, b)).toEqual({ source: "right", target: "left" });
  });

  it("recognizes an unequal-width same-column skip by its shared reading edge", async () => {
    const { graph } = await compileDiagramLayout(fixture("skip"), { preferWorker: false, timeLaneLayout: true });
    const source = graph.nodes.find(node => node.id === "0-goal")!;
    const target = graph.nodes.find(node => node.id === "0-release")!;
    expect(source.x).toBe(target.x);
    expect(source.width).not.toBe(target.width);
    const sides = timeLanePortSides(graph, source, target)!;
    expect(sides.source).toBe(sides.target);
    expect(["left", "right"]).toContain(sides.source);
  });

  it("keeps diamond anchors on the actual perimeter when parallel lines have offsets", async () => {
    const { graph } = await compileDiagramLayout(fixture("diamond"), { preferWorker: false, timeLaneLayout: true });
    const source = graph.nodes.find(node => node.id === "0-a")!;
    const target = graph.nodes.find(node => node.id === "0-release")!;
    const raw = chooseEdgeEndpoints(source, target, "LR", 6, "bottom", "top");
    const anchored = timeLaneAnchors(graph, raw, source, target);
    expect(anchored.start).toEqual(raw.start);
    expect(anchored.end).toEqual({ x: target.x + target.width / 2, y: target.y });
  });
});
