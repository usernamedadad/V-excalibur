import type { DiagramDocument, SemanticEdge } from "../ir/types";
import type { CompositionPlan, CompositionPlanIssue } from "./types";

export function validateCompositionPlan(
  plan: CompositionPlan,
  document: DiagramDocument,
): CompositionPlanIssue[] {
  const issues: CompositionPlanIssue[] = [];
  const semanticElementIds = [
    ...document.semantic.containers.map((item) => item.id),
    ...document.semantic.nodes.map((item) => item.id),
  ];
  const semanticEdgeIds = document.semantic.edges.map((item) => item.id);
  const placementIds = plan.placements.map((item) => item.sourceId);
  const relationIds = plan.relations.map((item) => item.sourceId);
  validateIdentity(plan, document, issues);
  if (plan.intent?.family !== document.intent.composition?.family
    || plan.intent?.anchorId !== document.intent.composition?.anchorId
    || plan.intent?.source !== document.intent.composition?.source) {
    issue(issues, "composition-intent-mismatch", "构图计划丢失或改变了文档空间意图", [plan.id]);
  }
  compareCoverage(issues, "placement-coverage", semanticElementIds, placementIds, "构图元素");
  compareCoverage(issues, "reading-order-coverage", semanticElementIds, plan.readingOrder, "阅读顺序");
  compareCoverage(issues, "relation-coverage", semanticEdgeIds, relationIds, "构图关系");
  duplicateIssue(issues, "duplicate-primary-path", plan.primaryPath, "主链路包含重复元素");
  duplicateIssue(issues, "duplicate-layout-backbone", plan.layoutBackbone, "布局主干包含重复元素");
  validatePlacements(plan, document, issues);
  validateModules(plan, document, issues);
  validateRelations(plan, document, issues);
  validatePrimaryPath(plan, document.semantic.edges, issues);
  validateRoots(plan, issues);
  validateNumbers(plan, issues);
  return issues;
}

function validateIdentity(
  plan: CompositionPlan,
  document: DiagramDocument,
  issues: CompositionPlanIssue[],
) {
  if (plan.documentId !== document.id) issue(issues, "document-id-mismatch", "构图计划不属于当前文档", [plan.documentId]);
  if (plan.semanticRevision !== document.revision) issue(issues, "revision-mismatch", "构图计划版本已过期", [plan.id]);
  if (plan.layoutStrategy !== document.kind) issue(issues, "strategy-mismatch", "构图策略与图类型不一致", [plan.id]);
  if (plan.direction !== document.constraints.direction) issue(issues, "direction-mismatch", "构图方向与文档约束不一致", [plan.id]);
  if (!plan.layoutGraphId) issue(issues, "missing-layout-graph-id", "布局图 ID 不能为空", [plan.id]);
}

function validatePlacements(
  plan: CompositionPlan,
  document: DiagramDocument,
  issues: CompositionPlanIssue[],
) {
  const semantic = new Map<string, { kind: "node" | "container"; parentId?: string }>();
  for (const item of document.semantic.containers) {
    semantic.set(item.id, { kind: "container", parentId: item.parentId });
  }
  for (const item of document.semantic.nodes) semantic.set(item.id, { kind: "node", parentId: item.parentId });
  const moduleIds = new Set(plan.modules.map((item) => item.sourceId));
  for (const placement of plan.placements) {
    const source = semantic.get(placement.sourceId);
    if (source?.kind !== placement.elementKind) {
      issue(issues, "element-kind-mismatch", `元素 ${placement.sourceId} 类型与语义文档不一致`, [placement.sourceId]);
    }
    if (source?.parentId !== placement.parentModuleId) {
      issue(issues, "placement-parent-mismatch", `元素 ${placement.sourceId} 模块归属与语义文档不一致`, [placement.sourceId]);
    }
    if (placement.parentModuleId && !moduleIds.has(placement.parentModuleId)) {
      issue(issues, "unknown-placement-parent", `元素 ${placement.sourceId} 指向未知模块`, [placement.sourceId]);
    }
  }
  const nodes = new Set(document.semantic.nodes.map((item) => item.id));
  const invalidBackbone = plan.layoutBackbone.filter((id) => !nodes.has(id));
  if (invalidBackbone.length) issue(issues, "invalid-layout-backbone", "布局主干包含未知节点", invalidBackbone);
}

export function assertCompositionPlan(plan: CompositionPlan, document: DiagramDocument): void {
  const issues = validateCompositionPlan(plan, document);
  if (!issues.length) return;
  throw new Error(`CompositionPlan 校验失败: ${issues.map((item) => item.message).join("；")}`);
}

function validateModules(
  plan: CompositionPlan,
  document: DiagramDocument,
  issues: CompositionPlanIssue[],
) {
  const containers = new Map(document.semantic.containers.map((item) => [item.id, item]));
  compareCoverage(issues, "module-coverage", [...containers.keys()], plan.modules.map((item) => item.sourceId), "模块");
  const placementById = new Map(plan.placements.map((item) => [item.sourceId, item]));
  const moduleById = new Map(plan.modules.map((item) => [item.sourceId, item]));
  for (const compositionModule of plan.modules) {
    const semantic = containers.get(compositionModule.sourceId);
    if (semantic?.parentId !== compositionModule.parentModuleId) issue(
      issues,
      "invalid-module-parent",
      `模块 ${compositionModule.sourceId} 的父级与语义文档不一致`,
      [compositionModule.sourceId],
    );
    const expectedMembers = plan.placements
      .filter((item) => item.parentModuleId === compositionModule.sourceId)
      .map((item) => item.sourceId);
    compareCoverage(
      issues,
      "module-member-coverage",
      expectedMembers,
      compositionModule.memberIds,
      `模块 ${compositionModule.sourceId} 成员`,
    );
    for (const memberId of compositionModule.memberIds) {
      if (!placementById.has(memberId)) issue(issues, "unknown-module-member", `模块成员 ${memberId} 不存在`, [memberId]);
    }
    if (hasModuleCycle(compositionModule.sourceId, moduleById)) {
      issue(issues, "module-cycle", `模块 ${compositionModule.sourceId} 存在循环嵌套`, [compositionModule.sourceId]);
    }
  }
}

function validateRelations(
  plan: CompositionPlan,
  document: DiagramDocument,
  issues: CompositionPlanIssue[],
) {
  const edgeById = new Map(document.semantic.edges.map((item) => [item.id, item]));
  const elementIds = new Set(plan.placements.map((item) => item.sourceId));
  for (const relation of plan.relations) {
    const semantic = edgeById.get(relation.sourceId);
    if (!semantic || semantic.sourceId !== relation.sourceElementId || semantic.targetId !== relation.targetElementId) {
      issue(issues, "invalid-relation-source", `关系 ${relation.sourceId} 与语义文档不一致`, [relation.sourceId]);
    }
    if (!elementIds.has(relation.sourceElementId) || !elementIds.has(relation.targetElementId)) {
      issue(issues, "invalid-relation-endpoint", `关系 ${relation.sourceId} 存在无效端点`, [relation.sourceId]);
    }
    if (!elementIds.has(relation.layoutSourceElementId) || !elementIds.has(relation.layoutTargetElementId)) {
      issue(issues, "invalid-layout-relation-endpoint", `关系 ${relation.sourceId} 的布局端点无效`, [relation.sourceId]);
    }
  }
}

function validatePrimaryPath(
  plan: CompositionPlan,
  edges: SemanticEdge[],
  issues: CompositionPlanIssue[],
) {
  const nodeIds = new Set(plan.placements.filter((item) => item.elementKind === "node").map((item) => item.sourceId));
  const unknown = plan.primaryPath.filter((id) => !nodeIds.has(id));
  if (unknown.length) issue(issues, "invalid-primary-path-node", "主链路包含未知节点", unknown);
  for (let index = 1; index < plan.primaryPath.length; index += 1) {
    const sourceId = plan.primaryPath[index - 1];
    const targetId = plan.primaryPath[index];
    const connected = edges.some((edge) => edge.sourceId === sourceId && edge.targetId === targetId
      || edge.sourceId === targetId && edge.targetId === sourceId);
    if (!connected) issue(issues, "disconnected-primary-path", `主链路 ${sourceId} → ${targetId} 不连续`, [sourceId, targetId]);
  }
}

function validateRoots(plan: CompositionPlan, issues: CompositionPlanIssue[]) {
  const expected = plan.placements.filter((item) => !item.parentModuleId).map((item) => item.sourceId);
  compareCoverage(issues, "root-coverage", expected, plan.rootElementIds, "根元素");
}

function validateNumbers(plan: CompositionPlan, issues: CompositionPlanIssue[]) {
  for (const placement of plan.placements) {
    if (!isNonNegativeInteger(placement.order)) issue(issues, "invalid-placement-order", `元素 ${placement.sourceId} 的顺序无效`, [placement.sourceId]);
    if (placement.rank !== undefined && !isNonNegativeInteger(placement.rank)) {
      issue(issues, "invalid-placement-rank", `元素 ${placement.sourceId} 的层级无效`, [placement.sourceId]);
    }
    if (placement.backboneIndex !== undefined && !isNonNegativeInteger(placement.backboneIndex)) {
      issue(issues, "invalid-backbone-index", `元素 ${placement.sourceId} 的主干顺序无效`, [placement.sourceId]);
    }
    for (const size of [placement.preferredWidth, placement.preferredHeight]) {
      if (size !== undefined && (!Number.isFinite(size) || size <= 0)) {
        issue(issues, "invalid-preferred-size", `元素 ${placement.sourceId} 的建议尺寸无效`, [placement.sourceId]);
      }
    }
  }
  for (const compositionModule of plan.modules) {
    if (!isNonNegativeInteger(compositionModule.order)) {
      issue(issues, "invalid-module-order", `模块 ${compositionModule.sourceId} 的顺序无效`, [compositionModule.sourceId]);
    }
  }
  for (const relation of plan.relations) {
    if (!Number.isFinite(relation.routingPriority)) {
      issue(issues, "invalid-routing-priority", `关系 ${relation.sourceId} 的路由优先级无效`, [relation.sourceId]);
    }
  }
  for (const [axis, spacing] of Object.entries(plan.spacing)) {
    if (!Number.isFinite(spacing) || spacing < 0 || spacing > 10_000) {
      issue(issues, "invalid-spacing", `${axis} 间距无效`, [plan.id]);
    }
  }
}

function isNonNegativeInteger(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}

function hasModuleCycle(
  startId: string,
  modules: Map<string, CompositionPlan["modules"][number]>,
): boolean {
  const visited = new Set<string>();
  let currentId: string | undefined = startId;
  while (currentId) {
    if (visited.has(currentId)) return true;
    visited.add(currentId);
    currentId = modules.get(currentId)?.parentModuleId;
  }
  return false;
}

function compareCoverage(
  issues: CompositionPlanIssue[],
  code: string,
  expected: string[],
  actual: string[],
  label: string,
) {
  const missing = expected.filter((id) => !actual.includes(id));
  const unknown = actual.filter((id) => !expected.includes(id));
  const duplicates = actual.filter((id, index) => actual.indexOf(id) !== index);
  if (missing.length || unknown.length || duplicates.length) issue(
    issues,
    code,
    `${label}覆盖不完整`,
    [...new Set([...missing, ...unknown, ...duplicates])],
  );
}

function duplicateIssue(
  issues: CompositionPlanIssue[],
  code: string,
  ids: string[],
  message: string,
) {
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (duplicates.length) issue(issues, code, message, [...new Set(duplicates)]);
}

function issue(
  issues: CompositionPlanIssue[],
  code: string,
  message: string,
  sourceIds: string[],
) {
  issues.push({ code, message, sourceIds });
}
