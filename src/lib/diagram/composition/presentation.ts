import { z } from "zod";
import type { DiagramDocument, DiagramSemanticModel } from "../ir/types";

const sourceId = z.string().min(1).max(120);

/** Relative presentation of existing content; no second semantic model or coordinates. */
export const canvasPresentationSchema = z.object({
  layout: z.enum(["around", "grid", "nested", "modules"]),
  anchorId: sourceId.optional(),
  regions: z.array(z.object({
    sourceId,
    itemIds: z.array(sourceId).min(1).max(200),
  }).strict()).min(1).max(12),
}).strict();

export type CanvasPresentation = z.infer<typeof canvasPresentationSchema>;

export function presentationIssues(presentation: CanvasPresentation, semantic: DiagramSemanticModel): string[] {
  const nodes = new Map(semantic.nodes.map(node => [node.id, node]));
  const containers = new Map(semantic.containers.map(container => [container.id, container]));
  const regions = new Set(presentation.regions.map(region => region.sourceId));
  const seen = new Set<string>();
  const issues: string[] = [];
  if (regions.size !== presentation.regions.length) issues.push("展示区域重复引用来源");
  if (presentation.layout === "modules" && presentation.anchorId) issues.push("模块表达不使用全局中心节点");
  if (presentation.layout === "around" && (!presentation.anchorId || !nodes.has(presentation.anchorId))) {
    issues.push("中心围绕组织必须引用已有主题节点");
  }
  if (presentation.anchorId && ((!nodes.has(presentation.anchorId) && !containers.has(presentation.anchorId)) || regions.has(presentation.anchorId))) {
    issues.push("展示主题必须引用区域外的已有内容");
  }
  for (const region of presentation.regions) {
    if (!nodes.has(region.sourceId) && !containers.has(region.sourceId)) issues.push(`区域来源不存在: ${region.sourceId}`);
    if (presentation.layout === "modules" && !containers.has(region.sourceId)) issues.push(`模块表达必须引用真实容器: ${region.sourceId}`);
    for (const id of region.itemIds) {
      const node = nodes.get(id);
      if (!node || regions.has(id) || id === presentation.anchorId || seen.has(id)) {
        issues.push(`条目来源无效或重复: ${id}`);
        continue;
      }
      seen.add(id);
      if (hasStructuredContent(node.data)) issues.push(`条目包含结构化成员，必须保留为组件: ${id}`);
      const hierarchy = semantic.edges.filter(edge => edge.sourceId === region.sourceId && edge.targetId === id && edge.kind === "hierarchy");
      if (node.parentId !== region.sourceId && !hierarchy.length) issues.push(`条目缺少对应归属关系: ${id}`);
      if (semantic.edges.some(edge => (edge.sourceId === id || edge.targetId === id) && !hierarchy.includes(edge))) {
        issues.push(`条目具有独立关系，必须保留为组件: ${id}`);
      }
    }
  }
  return issues;
}

function hasStructuredContent(data: Record<string, unknown> | undefined): boolean {
  return ["attributes", "fields", "columns", "members", "methods", "operations"].some(key => {
    const value = data?.[key];
    return Array.isArray(value) ? value.length > 0 : Boolean(value);
  });
}

/** A complete existing containment tree needs no invented nodes or model-only hint. */
export function inferKnowledgeContainment(document: DiagramDocument): CanvasPresentation | undefined {
  if (document.kind !== "generic" && document.kind !== "mindmap") return undefined;
  const { nodes, containers, edges } = document.semantic;
  if (!containers.length && !document.intent.userSelectedDirection) return inferNodeHierarchy(document);
  const roots = containers.filter(container => !container.parentId);
  if (roots.length !== 1 || !nodes.length) return undefined;
  const root = roots[0];
  const groups = containers.filter(container => container.parentId === root.id);
  if (!groups.length || groups.length > 12 || containers.length !== groups.length + 1) return undefined;
  const groupIds = new Set(groups.map(group => group.id));
  if (nodes.some(node => !node.parentId || !groupIds.has(node.parentId) || node.ports?.length || hasStructuredContent(node.data))) return undefined;
  const nodeById = new Map(nodes.map(node => [node.id, node]));
  if (edges.some(edge => edge.kind !== "hierarchy" || !(
    edge.sourceId === root.id && groupIds.has(edge.targetId)
    || groupIds.has(edge.sourceId) && nodeById.get(edge.targetId)?.parentId === edge.sourceId
  ))) return undefined;
  const presentation: CanvasPresentation = { layout: "nested", anchorId: root.id,
    regions: groups.map(group => ({ sourceId: group.id, itemIds: nodes.filter(node => node.parentId === group.id).map(node => node.id) })) };
  if (presentation.regions.some(region => !region.itemIds.length) || presentationIssues(presentation, document.semantic).length) return undefined;
  return presentation;
}

/** The same complete two-level hierarchy may use nodes instead of containers. */
function inferNodeHierarchy(document: DiagramDocument): CanvasPresentation | undefined {
  const { nodes, edges } = document.semantic;
  if (!nodes.length || edges.length !== nodes.length - 1
    || edges.some(edge => edge.kind !== "hierarchy" || !edge.directed)
    || nodes.some(node => node.ports?.length || hasStructuredContent(node.data))) return;
  const roots = nodes.filter(node => !edges.some(edge => edge.targetId === node.id));
  if (roots.length !== 1) return;
  const root = roots[0];
  const groups = edges.filter(edge => edge.sourceId === root.id).map(edge => edge.targetId);
  if (!groups.length || groups.length > 12 || new Set(groups).size !== groups.length) return;
  const presentation: CanvasPresentation = { layout: "nested", anchorId: root.id,
    regions: groups.map(sourceId => ({ sourceId,
      itemIds: edges.filter(edge => edge.sourceId === sourceId).map(edge => edge.targetId),
    })) };
  const covered = new Set([root.id, ...groups, ...presentation.regions.flatMap(region => region.itemIds)]);
  if (covered.size !== nodes.length || nodes.some(node => !covered.has(node.id))
    || presentation.regions.some(region => !region.itemIds.length)
    || edges.some(edge => edge.sourceId !== root.id && !groups.includes(edge.sourceId))
    || presentationIssues(presentation, document.semantic).length) return;
  return presentation;
}
