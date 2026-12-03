import { z } from "zod";
import type { DiagramSemanticModel } from "../ir/types";

/** Relative organization only. Sizes, coordinates and routes remain program-owned. */
export const moduleLayoutSchema = z.object({
  arrangement: z.enum(["rows", "columns", "flow"]),
  regions: z.array(z.object({
    sourceId: z.string().min(1).max(120),
    direction: z.enum(["LR", "TD", "RL", "BT"]),
    layout: z.enum(["grid", "flow", "list"]).optional(),
    wrapAfter: z.number().int().min(2).max(6).optional(),
    placement: z.object({
      relativeTo: z.string().min(1).max(120),
      side: z.enum(["above", "below", "left", "right"]),
    }).strict().optional(),
  }).strict()).max(80),
}).strict();

export type ModuleLayoutIntent = z.infer<typeof moduleLayoutSchema>;

export function moduleLayoutIssues(intent: ModuleLayoutIntent, semantic: Pick<DiagramSemanticModel, "containers"> & Partial<Pick<DiagramSemanticModel, "nodes">>): string[] {
  const elements = [...semantic.containers, ...(semantic.nodes ?? [])];
  const ids = new Set(elements.map(element => element.id));
  const containerIds = new Set(semantic.containers.map(container => container.id));
  const parents = new Map(elements.map(element => [element.id, element.parentId]));
  const seen = new Set<string>();
  const issues: string[] = [];
  for (const region of intent.regions) {
    if (!ids.has(region.sourceId)) issues.push(`区域组织引用了不存在的对象 ${region.sourceId}`);
    if (ids.has(region.sourceId) && !containerIds.has(region.sourceId)
      && (!region.placement || region.layout || region.wrapAfter !== undefined)) {
      issues.push(`独立组件仅支持位置提示，不支持区域内部排版: ${region.sourceId}`);
    }
    if (seen.has(region.sourceId)) issues.push(`区域组织重复引用 ${region.sourceId}`);
    seen.add(region.sourceId);
    if (region.placement && (!ids.has(region.placement.relativeTo) || region.placement.relativeTo === region.sourceId)) {
      issues.push(`区域定位引用无效: ${region.sourceId}`);
    }
    if (region.placement && parents.get(region.sourceId) !== parents.get(region.placement.relativeTo)) {
      issues.push(`区域定位必须引用同级对象: ${region.sourceId}`);
    }
  }
  const anchors = new Map(intent.regions.filter(region => region.placement).map(region => [region.sourceId, region.placement!.relativeTo]));
  for (const id of anchors.keys()) {
    const path = new Set<string>();
    let current: string | undefined = id;
    while (current && anchors.has(current)) {
      if (path.has(current)) { issues.push(`区域定位存在循环: ${id}`); break; }
      path.add(current);
      current = anchors.get(current);
    }
  }
  return issues;
}

/** Older documents can benefit without guessing topic names or altering their graph. */
export function inferModuleLayout(semantic: DiagramSemanticModel, kind?: string): ModuleLayoutIntent | undefined {
  if (semantic.containers.some(container => container.parentId || /^(pool|lane)$/i.test(container.kind))) return;
  const regions = semantic.containers.map(container => {
    const members = new Set(semantic.nodes.filter(node => node.parentId === container.id).map(node => node.id));
    const internal = semantic.edges.filter(edge => edge.directed && members.has(edge.sourceId) && members.has(edge.targetId)
      && /^(control|data|call|flow|sequence-flow)$/.test(String(edge.data?.relationRole ?? edge.kind)));
    return { sourceId: container.id, chain: members.size >= 3 && internal.length >= members.size - 1 };
  });
  const phases = regions.filter(region => region.chain).length >= 2;
  if (!phases && (kind !== "architecture" || regions.length < 2)) return;
  return { arrangement: phases ? "rows" : "flow", regions: (phases
    ? [...regions].sort((a, b) => Number(b.chain) - Number(a.chain)) : regions).map(region => ({
    sourceId: region.sourceId, direction: "LR", ...(region.chain ? { wrapAfter: 4 } : {}),
  })) };
}
