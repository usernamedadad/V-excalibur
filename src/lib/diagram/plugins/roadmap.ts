import type { DiagramDiagnostic, DiagramSemanticModel } from "../ir/types";
import { buildGenericLayoutGraph, genericDiagramPlugin, genericSemanticSchema } from "./generic";
import type { DiagramKindPlugin, LayoutGraphInput } from "./types";

/** Chronology must be declared upstream, never guessed from labels or IDs. */
export function orderedRoadmapPhases(model: DiagramSemanticModel) {
  const phases = model.containers;
  if (!phases.length || phases.some(phase => phase.kind !== "phase" || phase.parentId
    || typeof phase.data?.order !== "number" || !Number.isFinite(phase.data.order))) return undefined;
  const orders = phases.map(phase => phase.data!.order as number);
  if (new Set(orders).size !== orders.length) return undefined;
  const ids = new Set(phases.map(phase => phase.id));
  if (model.nodes.some(node => node.parentId && !ids.has(node.parentId))) return undefined;
  return [...phases].sort((a, b) => (a.data!.order as number) - (b.data!.order as number));
}

export const roadmapPlugin: DiagramKindPlugin = {
  kind: "roadmap",
  supportLevel: "experimental",
  semanticSchema: genericSemanticSchema,
  normalize: genericDiagramPlugin.normalize,
  validate(model) {
    const phases = orderedRoadmapPhases(model);
    const ids = new Set(phases?.map(phase => phase.id));
    const diagnostics = genericDiagramPlugin.validate(model).flatMap(diagnostic => {
      if (diagnostic.code !== "semantic-isolated-node" || !phases) return [diagnostic];
      // Explicit temporal membership is meaningful even without dependency edges.
      const elementIds = diagnostic.elementIds?.filter(id => {
        const node = model.nodes.find(item => item.id === id);
        return !node?.parentId || !ids.has(node.parentId);
      });
      return elementIds?.length ? [{ ...diagnostic, elementIds }] : [];
    });
    if (!phases) diagnostics.push({ code: "roadmap-unresolved-stages", severity: "warning",
      message: "阶段需为顶层 phase，并提供唯一 data.order；缺少可靠阶段顺序时保留通用布局，不猜测日期。" });
    return diagnostics as DiagramDiagnostic[];
  },
  buildLayoutGraph(model): LayoutGraphInput {
    const generic = buildGenericLayoutGraph(model);
    const phases = orderedRoadmapPhases(model);
    if (!phases) return generic;
    const rank = new Map(phases.map((phase, index) => [phase.id, index]));
    const nodes = new Map(model.nodes.map(node => [node.id, node]));
    const tracks = new Map<string, number>();
    for (const node of model.nodes) {
      const track = trackId(node.data?.track);
      if (!tracks.has(track)) tracks.set(track, tracks.size);
    }
    const order = new Map([...model.nodes].sort((a, b) =>
      (rank.get(a.parentId ?? "") ?? -1) - (rank.get(b.parentId ?? "") ?? -1)
      || tracks.get(trackId(a.data?.track))! - tracks.get(trackId(b.data?.track))!
      || localOrder(a.data?.order) - localOrder(b.data?.order)
      || model.nodes.indexOf(a) - model.nodes.indexOf(b))
      .map((node, index) => [node.id, index]));
    return { ...generic, layoutFamily: "time-lanes", children: generic.children.map(child => {
      const node = nodes.get(child.id);
      return { ...child, rank: rank.get(child.parentId ?? child.id),
        order: rank.get(child.id) ?? order.get(child.id) ?? child.order,
        laneId: node?.parentId ? trackId(node.data?.track) : undefined };
    }) };
  },
};

function trackId(value: unknown): string {
  return typeof value === "string" && value.trim() ? value.trim() : "items";
}

function localOrder(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
