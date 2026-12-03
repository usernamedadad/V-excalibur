import type { DiagramDiagnostic, DiagramSemanticModel } from "../ir/types";

const PLACEHOLDER_LABEL = /^(?:(?:节点|模块|步骤|组件|服务|系统|对象)\s*[-_]?\d+|(?:node|module|step|component|service|system|item)\s*[-_]?\d+|tbd|todo|未命名|待定)$/i;
const GENERIC_OUTPUT_LABEL = /^(?:(?:最终)?(?:结果|响应|输出)|(?:final\s+)?(?:result|response|output))$/i;

export function normalizeSemanticModel(model: DiagramSemanticModel): DiagramSemanticModel {
  return {
    ...model,
    nodes: model.nodes.map((node) => ({
      ...node,
      label: node.label.trim(),
      description: node.description?.trim() || undefined,
    })),
    containers: model.containers.map((container) => ({
      ...container,
      label: container.label.trim(),
    })),
    edges: model.edges.map((edge) => ({
      ...edge,
      label: edge.label?.trim() || undefined,
    })),
  };
}

export function evaluateSemanticQuality(model: DiagramSemanticModel): DiagramDiagnostic[] {
  const diagnostics: DiagramDiagnostic[] = [];
  const degree = new Map(model.nodes.map((node) => [node.id, 0]));
  const children = new Map(model.containers.map((container) => [container.id, 0]));
  const relationKeys = new Map<string, string>();

  for (const node of model.nodes) {
    if (node.parentId && children.has(node.parentId)) children.set(node.parentId, children.get(node.parentId)! + 1);
    if (PLACEHOLDER_LABEL.test(node.label)) {
      diagnostics.push(warning("semantic-placeholder-label", [node.id], `节点“${node.label}”仍是占位名称`));
    }
    if (/^(output|result|response)$/i.test(node.kind) && GENERIC_OUTPUT_LABEL.test(node.label)) {
      diagnostics.push(warning("semantic-generic-output-label", [node.id],
        `输出节点 ${node.id} 只写“${node.label}”，无法看出实际产物。请依据原始请求和上游关系在该节点标签写清产物，不要创建重复输出节点；无法确定时保留原意与诊断。`));
    }
  }
  for (const container of model.containers) {
    if (container.parentId && children.has(container.parentId)) children.set(container.parentId, children.get(container.parentId)! + 1);
  }
  for (const container of model.containers) {
    if (children.get(container.id) === 0) {
      diagnostics.push(warning("semantic-empty-container", [container.id], `边界“${container.label}”没有包含任何内容`));
    }
  }
  for (const edge of model.edges) {
    if (degree.has(edge.sourceId)) degree.set(edge.sourceId, degree.get(edge.sourceId)! + 1);
    if (degree.has(edge.targetId)) degree.set(edge.targetId, degree.get(edge.targetId)! + 1);
    const key = [edge.sourceId, edge.targetId, edge.kind, edge.label || ""].join("::");
    const duplicate = relationKeys.get(key);
    if (duplicate) {
      diagnostics.push(warning("semantic-duplicate-relation", [duplicate, edge.id], "存在语义完全相同的重复关系"));
    } else {
      relationKeys.set(key, edge.id);
    }
  }

  if (model.nodes.length > 2) {
    const isolated = [...degree].filter(([, count]) => count === 0).map(([id]) => id);
    if (isolated.length) diagnostics.push(warning("semantic-isolated-node", isolated, "存在未连接到图表结构的节点"));
  }
  if (model.nodes.length >= 4 && !hasImportance(model)) {
    diagnostics.push(info("semantic-flat-hierarchy", "图表尚未标注主链路与辅助信息，视觉层级可能不够清晰"));
  }
  return diagnostics;
}

function hasImportance(model: DiagramSemanticModel): boolean {
  return model.nodes.some((node) => node.importance) || model.edges.some((edge) => edge.importance);
}

function warning(code: string, elementIds: string[], message: string): DiagramDiagnostic {
  return { code, elementIds, message, severity: "warning" };
}

function info(code: string, message: string): DiagramDiagnostic {
  return { code, message, severity: "info" };
}
