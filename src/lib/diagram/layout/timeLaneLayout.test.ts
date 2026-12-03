import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { analyzeIntentRules } from "../planning/intentRules";
import { roadmapPlugin } from "../plugins/roadmap";
import { buildCompositionPlan } from "../composition/buildCompositionPlan";
import { buildLayoutGraph } from "./buildLayoutGraph";
import { compileDiagramLayout } from "./compileLayout";
import { renderExcalidrawProjection } from "../renderers/excalidraw/render";
import { syncExcalidrawScene } from "../renderers/excalidraw/sync";
import { canLayoutTimeLanes } from "./timeLaneLayout";
import { timeLanePortSides } from "../routing/timeLanePorts";

function example(title: string, direction: "LR" | "RL" = "LR") {
  const doc = createDiagramDocument({ id: "time-grid", title, kind: "roadmap", direction });
  doc.semantic.containers = [
    { id: "late", kind: "phase", label: "Validation", data: { order: 20 } },
    { id: "early", kind: "phase", label: "Exploration", data: { order: 10 } },
    { id: "final", kind: "phase", label: "Delivery", data: { order: 30 } },
  ];
  doc.semantic.nodes = [
    { id: "a", kind: "task", label: "Investigate requirements", parentId: "early", data: { track: "research", order: 1 } },
    { id: "b", kind: "task", label: "Validate findings", parentId: "late", data: { track: "research", order: 1 } },
    { id: "c", kind: "task", label: "Independent implementation", parentId: "early", data: { track: "delivery", order: 2 } },
    { id: "d", kind: "milestone", label: "Acceptance", parentId: "final", data: { track: "delivery", order: 2 } },
    { id: "goal", kind: "goal", label: title },
  ];
  doc.semantic.edges = [{ id: "dependency", kind: "dependency", sourceId: "b", targetId: "a", directed: true }];
  return doc;
}

describe("time-lane composition", () => {
  it.each(["产品路线图", "Museum exhibition roadmap", "Clinical research road map"])("recognizes %s without a domain template", title => {
    expect(analyzeIntentRules(title)).toMatchObject({ kind: "roadmap", direction: "LR" });
    const doc = example(title);
    const plan = buildCompositionPlan(doc, roadmapPlugin.buildLayoutGraph(doc.semantic));
    expect(plan).toMatchObject({ layoutStrategy: "roadmap", layoutFamily: "time-lanes", primaryPath: [] });
    expect(plan.relations[0].channelIntent).toBe("cross-module");
    expect(roadmapPlugin.validate(doc.semantic).filter(d => d.code === "semantic-isolated-node")
      .flatMap(d => d.elementIds)).toEqual(["goal"]);
  });

  it.each(["LR", "RL"] as const)("preserves every relation and aligns ordered stages / tracks in %s", async direction => {
    const doc = example("Independent cross-domain phases", direction);
    const before = structuredClone(doc);
    const result = await compileDiagramLayout(doc, { preferWorker: false, timeLaneLayout: true });
    const repeat = await compileDiagramLayout(doc, { preferWorker: false, timeLaneLayout: true });
    expect(result.graph).toEqual(repeat.graph);
    expect(doc).toEqual(before);
    expect(result.graph.metadata.engineVersion).toBe("time-lanes-1");
    const phases = new Map(result.graph.containers.map(phase => [phase.id, phase]));
    expect((phases.get("early")!.x < phases.get("late")!.x)).toBe(direction === "LR");
    expect(new Set([...phases.values()].map(phase => phase.y)).size).toBe(1);
    const nodes = new Map(result.graph.nodes.map(node => [node.id, node]));
    expect(nodes.get("a")!.y).toBe(nodes.get("b")!.y);
    expect(nodes.get("c")!.y).toBe(nodes.get("d")!.y);
    expect(result.graph.edges.map(e => [e.id, e.sourceId, e.targetId])).toEqual([["dependency", "b", "a"]]);
    expect(result.report.passed).toBe(true);
    expect(result.report.metrics).toMatchObject({ nodeOverlapCount: 0, edgeThroughNodeCount: 0,
      invalidEndpointCount: 0, textOverflowCount: 0, containerOverflowCount: 0 });
  });

  it("uses vertical same-column ports, preserves explicit ports and compiled native routes", async () => {
    const doc = example("Port and native projection probe");
    doc.semantic.edges.push({ id: "vertical", kind: "supports", sourceId: "a", targetId: "c", directed: true });
    doc.semantic.nodes[1].ports = [{ id: "top-out", role: "output", side: "top" }];
    doc.semantic.edges[0].sourcePortId = "top-out";
    const { graph } = await compileDiagramLayout(doc, { preferWorker: false, timeLaneLayout: true });
    const a = graph.nodes.find(n => n.id === "a")!;
    const c = graph.nodes.find(n => n.id === "c")!;
    expect(timeLanePortSides(graph, a, c)).toEqual({ source: "bottom", target: "top" });
    const b = graph.nodes.find(n => n.id === "b")!;
    expect(graph.edges[0].points[0].y).toBe(b.y);
    const projection = renderExcalidrawProjection(doc, graph);
    expect(projection.elements.filter(e => e.type === "arrow").every(e =>
      (e.customData as { autoflow: { routeMode: string } }).autoflow.routeMode === "compiled-orthogonal")).toBe(true);
    expect(projection.elements.some(e => e.type === "diamond")).toBe(true);
    const saved = syncExcalidrawScene(doc, projection.elements);
    expect(saved.semantic.edges).toEqual(doc.semantic.edges);
  });

  it.each(["missing", "duplicate", "nested"])("does not invent chronology for %s stage data", issue => {
    const doc = example("Invalid stages");
    if (issue === "missing") delete doc.semantic.containers[0].data;
    if (issue === "duplicate") doc.semantic.containers[0].data!.order = 10;
    if (issue === "nested") doc.semantic.containers[0].parentId = "early";
    const hints = roadmapPlugin.buildLayoutGraph(doc.semantic);
    expect(hints.layoutFamily).toBeUndefined();
    expect(roadmapPlugin.validate(doc.semantic).some(d => d.code === "roadmap-unresolved-stages")).toBe(true);
    expect(canLayoutTimeLanes(buildLayoutGraph(doc, undefined, undefined, hints))).toBe(false);
  });

  it.each(["position", "size", "route"] as const)("declines %s locks rather than reflowing edited content", async lock => {
    const doc = example("Protected edits");
    const previous = (await compileDiagramLayout(doc, { preferWorker: false, timeLaneLayout: true })).graph;
    doc.constraints.locks = [{ elementId: lock === "route" ? "dependency" : "a", [lock]: true }];
    const result = await compileDiagramLayout(doc, { previous, preferWorker: false, search: false, timeLaneLayout: true });
    expect(result.graph.metadata.engineVersion).not.toBe("time-lanes-1");
    if (lock === "position") expect(result.graph.nodes.find(n => n.id === "a")).toMatchObject({
      x: previous.nodes.find(n => n.id === "a")!.x, y: previous.nodes.find(n => n.id === "a")!.y });
    if (lock === "size") expect(result.graph.nodes.find(n => n.id === "a")!.width).toBe(previous.nodes.find(n => n.id === "a")!.width);
    if (lock === "route") expect(result.graph.edges[0].points).toEqual(previous.edges[0].points);
  });

  it("does not enable the candidate in the default generation compiler", async () => {
    const result = await compileDiagramLayout(example("Candidate remains internal"), { preferWorker: false });
    expect(result.graph.metadata.engineVersion).not.toBe("time-lanes-1");
  });

  it("handles an edge-free exhibition schedule without inventing flow steps", async () => {
    const doc = createDiagramDocument({ id: "exhibition", kind: "roadmap", direction: "LR" });
    doc.semantic.containers = ["Collect", "Conserve", "Install", "Open"].map((label, order) =>
      ({ id: `p${order}`, kind: "phase", label, data: { order } }));
    doc.semantic.nodes = [
      { id: "catalog", kind: "task", label: "Catalogue loans", parentId: "p0", data: { track: "collection" } },
      { id: "inspect", kind: "task", label: "Condition check", parentId: "p1", data: { track: "collection" } },
      { id: "install", kind: "task", label: "Install display", parentId: "p2", data: { track: "space" } },
      { id: "open", kind: "milestone", label: "Public opening", parentId: "p3", data: { track: "space" } },
    ];
    expect(roadmapPlugin.validate(doc.semantic).some(d => d.code === "semantic-isolated-node")).toBe(false);
    const result = await compileDiagramLayout(doc, { preferWorker: false, timeLaneLayout: true });
    expect(result.graph.edges).toEqual([]);
    expect(result.report.passed).toBe(true);
    expect(new Set(result.graph.containers.map(c => c.height)).size).toBe(1);
  });

  it("keeps multiple clinical tasks within one track cell without overlaps", async () => {
    const doc = createDiagramDocument({ id: "clinical", kind: "roadmap", direction: "LR" });
    doc.semantic.containers = [
      { id: "design", kind: "phase", label: "Protocol", data: { order: 3 } },
      { id: "pilot", kind: "phase", label: "Pilot", data: { order: 7 } },
    ];
    doc.semantic.nodes = [
      { id: "criteria", kind: "task", label: "Eligibility criteria", parentId: "design", data: { track: "protocol", order: 1 } },
      { id: "consent", kind: "task", label: "Consent review", parentId: "design", data: { track: "protocol", order: 2 } },
      { id: "recruit", kind: "task", label: "Recruit pilot cohort", parentId: "pilot", data: { track: "protocol" } },
      { id: "audit", kind: "milestone", label: "Safety review", parentId: "pilot", data: { track: "safety" } },
    ];
    doc.semantic.edges = [{ id: "requires", kind: "dependency", sourceId: "recruit", targetId: "consent", directed: true }];
    const { graph, report } = await compileDiagramLayout(doc, { preferWorker: false, timeLaneLayout: true });
    const criteria = graph.nodes.find(n => n.id === "criteria")!;
    const consent = graph.nodes.find(n => n.id === "consent")!;
    expect(consent.y).toBeGreaterThanOrEqual(criteria.y + criteria.height);
    expect(graph.nodes.find(n => n.id === "recruit")!.y).toBe(criteria.y);
    expect(report.passed).toBe(true);
  });
});
