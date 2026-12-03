import { describe, expect, it } from "vitest";
import { buildCompositionPlan } from "../composition/buildCompositionPlan";
import { parseDiagramDocument } from "../ir/schema";
import type { LayoutContainer, LayoutGraph } from "../layout/types";
import { compileDiagramLayout } from "../layout/compileLayout";
import { diagramPluginRegistry } from "../plugins/registry";
import { renderExcalidrawProjection } from "../renderers/excalidraw/render";
import { syncExcalidrawScene } from "../renderers/excalidraw/sync";
import { sceneFromDiagram } from "../../scene/fromDiagram";
import { assertSceneDocument } from "../../scene/validate";
import { evaluateGeneralityResult } from "./evaluateGenerality";
import { batch1ClosureBaselines, batch1ClosureCases } from "./batch1ClosureCases";
import { expectSafetyAdjustedMetrics } from "./routingSafetyAssertions";

describe("Batch 1 closure regression cases", () => {
  it("covers mixed roots, deep nesting and a feedback-heavy network", () => {
    expect(batch1ClosureCases.map((item) => item.id)).toEqual([
      "mixed-root-modules",
      "deeply-nested-modules",
      "complex-feedback-network",
    ]);
    expect(new Set(batch1ClosureCases.map((item) => item.domain)).size).toBe(3);
  });

  it("compiles every case through CompositionPlan, Layout, Scene and Excalidraw", async () => {
    for (const item of batch1ClosureCases) {
      const plugin = diagramPluginRegistry.get(item.document.kind);
      const plan = buildCompositionPlan(item.document, plugin.buildLayoutGraph(item.document.semantic));
      const first = await compileDiagramLayout(item.document, { preferWorker: false });
      const second = await compileDiagramLayout(item.document, { preferWorker: false });
      const scene = sceneFromDiagram(item.document, first.graph);
      const repeated = sceneFromDiagram(item.document, second.graph);
      const projection = renderExcalidrawProjection(item.document, first.graph, "2026-09-21T01:00:00.000Z");
      assertSceneDocument(scene);

      expect(scene.elements.map((element) => element.id), item.id)
        .toEqual(repeated.elements.map((element) => element.id));
      expect(first.report.passed, item.id).toBe(true);
      expect(first.report.metrics.nodeOverlapCount, item.id).toBe(0);
      expect(first.report.metrics.edgeThroughNodeCount, item.id).toBe(0);
      expect(first.report.diagnostics.filter((diagnostic) => diagnostic.code === "edge-crossing"), item.id)
        .toEqual([]);
      expect(first.report.metrics.containerOverflowCount, item.id).toBe(0);
      expect(first.report.diagnostics.filter((diagnostic) => diagnostic.code === "label-collision"), item.id)
        .toEqual([]);
      expect(first.report.metrics.groupingViolationCount, item.id).toBe(0);
      expect(projection.elements.filter((element) => element.type === "arrow"), item.id)
        .toHaveLength(item.document.semantic.edges.length);
      expect(projection.elements.filter((element) => element.type === "arrow").every((element) =>
        Boolean(element.start) && Boolean(element.end)), item.id).toBe(true);
      expectNestedContainment(first.graph);

      const semantic = evaluateGeneralityResult(item.fixture, item.document, first.graph, first.report);
      expect(semantic.passed, item.id).toBe(true);
      for (const edgeId of item.expectedFeedbackIds) {
        expect(plan.relations.find((relation) => relation.sourceId === edgeId)?.channelIntent, edgeId)
          .toBe("feedback");
      }
    }
  });

  it("survives serialized save and continue-edit without losing hierarchy or user content", async () => {
    const source = batch1ClosureCases.find((item) => item.id === "deeply-nested-modules")!.document;
    const compiled = await compileDiagramLayout(source, { preferWorker: false });
    const rendered = renderExcalidrawProjection(source, compiled.graph, "2026-09-21T01:00:00.000Z");
    const saved = parseDiagramDocument(JSON.parse(JSON.stringify({
      ...source,
      projections: { ...source.projections, excalidraw: rendered },
    })));
    const scene = saved.projections.excalidraw!.elements.map((element) => ({ ...element }));
    scene.push({ id: "user-note", type: "rectangle", x: 1200, y: 100, width: 180, height: 90 });
    scene.push({
      id: "user-link",
      type: "arrow",
      x: 0,
      y: 0,
      points: [[0, 0], [120, 0]],
      start: { id: "af-worker-shape" },
      end: { id: "user-note" },
    });

    const synced = syncExcalidrawScene(saved, scene, "2026-09-21T02:00:00.000Z");

    expect(synced.semantic.containers).toEqual(source.semantic.containers);
    expect(synced.semantic.edges).toEqual(expect.arrayContaining(source.semantic.edges));
    expect(synced.semantic.nodes.some((node) => node.id === "user_user-note")).toBe(true);
    expect(synced.semantic.edges).toContainEqual(expect.objectContaining({
      sourceId: "worker",
      targetId: "user_user-note",
      directed: true,
    }));
    expect(synced.projections.excalidraw?.elements.some((element) => element.id === "user-note")).toBe(true);
  });

  it("records deterministic closure quality metrics", async () => {
    for (const item of batch1ClosureCases) {
      const compiled = await compileDiagramLayout(item.document, { preferWorker: false });
      const scene = sceneFromDiagram(item.document, compiled.graph);
      const baseline = batch1ClosureBaselines[item.id];
      expectSafetyAdjustedMetrics(compiled.graph, compiled.report.metrics, baseline.metrics, item.id);
      const labels = compiled.graph.edges.filter(edge => edge.label && edge.labelBounds).length;
      expect(scene.elements.filter(element => element.id.endsWith("-label-backing")), item.id).toHaveLength(labels);
      expect(scene.elements.length, item.id).toBe(baseline.sceneElementCount + labels);
    }
  });
});

function expectNestedContainment(graph: LayoutGraph): void {
  const containers = new Map(graph.containers.map((container) => [container.id, container]));
  for (const container of graph.containers) {
    if (!container.parentId) continue;
    expect(contains(containers.get(container.parentId)!, container), container.id).toBe(true);
  }
  for (const node of graph.nodes) {
    if (!node.parentId) continue;
    expect(contains(containers.get(node.parentId)!, node), node.id).toBe(true);
  }
}

function contains(
  outer: LayoutContainer,
  inner: { x: number; y: number; width: number; height: number },
): boolean {
  return inner.x >= outer.x && inner.y >= outer.y
    && inner.x + inner.width <= outer.x + outer.width
    && inner.y + inner.height <= outer.y + outer.height;
}
