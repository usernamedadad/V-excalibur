import type { DiagramDocument } from "../ir/types";
import { buildCompositionPlan } from "../composition/buildCompositionPlan";
import { applyCompositionPlan } from "../composition/applyCompositionPlan";
import { compositionPlanToLayoutGraphInput } from "../composition/toLayoutGraphInput";
import { assertCompositionPlan } from "../composition/validateCompositionPlan";
import { diagramPluginRegistry } from "../plugins/registry";
import { repairLayoutGraph, type LayoutRepairResult } from "../quality/repair";
import { routeLayoutGraph } from "../routing/orthogonalRouter";
import type { RoutingOptions } from "../routing/types";
import { buildLayoutGraph } from "./buildLayoutGraph";
import { buildLayoutCandidates, DEFAULT_LAYOUT_SEARCH_POLICY, scoreLayoutQuality } from "./candidateSearch";
import { createCompileProfiler } from "./compileProfile";
import type { CompileLayoutOptions } from "./compileTypes";
import { projectSemanticDetail } from "./detailProjection";
import { layoutDiagram } from "./layoutEngine";
import { canUseModuleFirstLayout, layoutModulesFirst } from "./moduleFirstLayout";
import type { LayoutGraph } from "./types";
import { canLayoutTimeLanes, layoutTimeLanes } from "./timeLaneLayout";
import { canLayoutHubSpoke, layoutHubSpoke } from "./hubSpokeLayout";
import { layoutCanvasRegions } from "./canvasRegions";
import { inferKnowledgeContainment } from "../composition/presentation";
import { inferModuleLayout } from "../composition/moduleLayout";
import { prepareMixedModules } from "./mixedModules";

/** Identical algorithm for inline and worker execution; no nested layout workers. */
export async function compileDiagramLayoutCore(
  document: DiagramDocument, options: CompileLayoutOptions = {},
): Promise<LayoutRepairResult> {
  options.signal?.throwIfAborted();
  const profiler = createCompileProfiler(Boolean(options.onProfile));
  const plugin = diagramPluginRegistry.get(document.kind);
  const semantic = profiler.measure("semantic", () => options.canvasPresentation
    ? document.semantic : projectSemanticDetail(document.semantic, document.intent.detailLevel));
  const projectedDocument = semantic === document.semantic ? document : { ...document, semantic };
  const composition = profiler.measure("composition", () => {
    const plan = buildCompositionPlan(projectedDocument, plugin.buildLayoutGraph(semantic));
    assertCompositionPlan(plan, projectedDocument);
    return plan;
  });
  const input = profiler.measure("graph", () => applyCompositionPlan(
    buildLayoutGraph(projectedDocument, options.previous, options.measureWidth, compositionPlanToLayoutGraphInput(composition), options.textMeasurements?.nodes),
    composition,
  ));
  if (options.textMeasurements) {
    input.metadata.handDrawnText = true;
    for (const edge of input.edges) edge.labelMeasurement = options.textMeasurements.labels?.[edge.id];
    for (const container of input.containers) {
      const heading = options.textMeasurements.containers?.[container.id];
      if (!heading) continue;
      container.titleLines = heading.lines;
      container.headingHeight = heading.height;
      container.headingWidth = heading.width + 36;
      container.titleHeight = Math.max(40, heading.height + 16);
      container.width = Math.max(container.width, heading.width + 48);
      const description = options.textMeasurements.canvas?.[container.id]?.description;
      if (description) {
        container.headingWidth = Math.max(container.headingWidth, description.width + 36);
        container.descriptionLines = description.lines;
        container.titleHeight += description.height + 8;
        container.width = Math.max(container.width, description.width + 48);
      }
    }
  }
  if (options.canvasPresentation && !input.metadata.layoutFamily && !composition.intent) {
    input.metadata.moduleLayout = composition.moduleLayout
      ?? (!document.intent.userSelectedDirection ? inferModuleLayout(semantic, document.kind) : undefined);
  }
  const presentation = composition.presentation ?? inferKnowledgeContainment(projectedDocument);
  if (options.canvasPresentation && presentation?.layout === "modules" && options.textMeasurements) {
    prepareMixedModules(input, presentation, options.textMeasurements);
  }
  if (options.canvasPresentation && presentation && presentation.layout !== "modules" && options.textMeasurements) {
    const canvas = layoutCanvasRegions(input, projectedDocument, presentation, options.textMeasurements);
    const result = routeWithQualityFallback(canvas, options.routing, profiler, "canvas-regions");
    options.onProfile?.(profiler.result());
    return result;
  }
  const timeLayout = options.timeLaneLayout === true && canLayoutTimeLanes(input)
    && !document.constraints.locks.some(lock => lock.position || lock.size || lock.route);
  const hubLayout = options.compositionLayout === true && canLayoutHubSpoke(input)
    && !document.constraints.locks.some(lock => lock.position || lock.route);
  const specializedLayout = hubLayout ? layoutHubSpoke : timeLayout ? layoutTimeLanes
    : plugin.layout && (!plugin.canLayout || plugin.canLayout(input)) ? plugin.layout : undefined;
  const jobs = profiler.measure("candidates", () => {
    if (options.canvasPresentation && input.metadata.moduleLayout?.regions.some(region => region.placement || region.layout)
      && canUseModuleFirstLayout(input)) return [{ graph: input, moduleFirst: true }];
    const candidates = specializedLayout || options.search === false ? [input] : buildLayoutCandidates(input, options.search);
    return buildLayoutJobs(candidates, Boolean(specializedLayout), options.search);
  });
  let best: LayoutRepairResult | undefined;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const [index, job] of jobs.entries()) {
    options.signal?.throwIfAborted();
    const context = `candidate-${index}`;
    const laidOut = await profiler.measureAsync("layout", () => specializedLayout
      ? specializedLayout(job.graph)
      : job.moduleFirst ? layoutModulesFirst(job.graph)
        : layoutDiagram(job.graph, { ...options, preferWorker: false }), context);
    options.signal?.throwIfAborted();
    const result = routeWithQualityFallback(laidOut, options.routing, profiler, context);
    const score = profiler.measure("score", () => scoreLayoutQuality(result.report, result.graph), context);
    if (score >= bestScore) continue;
    best = result;
    bestScore = score;
  }
  options.signal?.throwIfAborted();
  options.onProfile?.(profiler.result());
  return best!;
}

function routeWithQualityFallback(
  graph: LayoutGraph, options: RoutingOptions = {},
  profiler: ReturnType<typeof createCompileProfiler>, context: string,
): LayoutRepairResult {
  const run = (routing: RoutingOptions, variant: string) => {
    const label = `${context}:${variant}`;
    const routed = profiler.measure("routing", () => routeLayoutGraph(graph, routing, profiler.routingSink(label)), label);
    return repairLayoutGraph(routed, routing, (stage, compute) => profiler.measure(stage, compute, label), profiler.routingSink(`${label}:repair`));
  };
  const baseline = run({ ...options, conflictGridSearch: false }, "baseline");
  if (options.conflictGridSearch === false || baseline.report.metrics.edgeCrossingCount === 0) return baseline;
  const refined = run({ ...options, conflictGridSearch: true }, "refined");
  return scoreLayoutQuality(refined.report) < scoreLayoutQuality(baseline.report) ? refined : baseline;
}

interface LayoutJob { graph: LayoutGraph; moduleFirst: boolean }
function buildLayoutJobs(candidates: LayoutGraph[], specialized: boolean, search: CompileLayoutOptions["search"]): LayoutJob[] {
  if (specialized || !canUseModuleFirstLayout(candidates[0])) {
    return candidates.map((graph) => ({ graph, moduleFirst: false }));
  }
  const limit = search === false ? 1 : search?.candidateLimit ?? DEFAULT_LAYOUT_SEARCH_POLICY.candidateLimit;
  const jobs: LayoutJob[] = [
    { graph: candidates[0], moduleFirst: true },
    { graph: candidates[0], moduleFirst: false },
    ...candidates.slice(1).map((graph) => ({ graph, moduleFirst: true })),
  ];
  return jobs.slice(0, Math.max(1, limit));
}
