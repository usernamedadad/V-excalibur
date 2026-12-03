import type { DiagramDiagnostic, DiagramSemanticModel, SemanticEdge } from "../../ir/types";
import { evaluateSemanticQuality, normalizeSemanticModel } from "../../planning/semanticQuality";
import { genericSemanticSchema } from "../generic";
import { buildDirectedLayoutGraph } from "../layoutHints";
import { diagnostic } from "../shared";
import type { DiagramKindPlugin } from "../types";
import { normalizeClassNode, validateMembers } from "./members";

const CLASS_KINDS = /^(?:class|interface|abstract-class|enum|enumeration)$/i;
const RELATION_KINDS = /^(?:association|dependency|inheritance|generalization|realization|aggregation|composition)$/i;
const HIERARCHY_KINDS = /^(?:inheritance|generalization|realization)$/i;

export const classDiagramPlugin: DiagramKindPlugin = {
  kind: "class",
  supportLevel: "experimental",
  semanticSchema: genericSemanticSchema,
  normalize(input) {
    const parsed = genericSemanticSchema.safeParse(input);
    if (!parsed.success) return { nodes: [], containers: [], edges: [] };
    const model = normalizeSemanticModel(parsed.data);
    return {
      ...model,
      nodes: model.nodes.map(normalizeClassNode),
      edges: model.edges.map((edge) => ({ ...edge, kind: normalizeRelationKind(edge.kind) })),
    };
  },
  validate(model) {
    return [...evaluateSemanticQuality(model), ...validateClassStructure(model)];
  },
  buildLayoutGraph(model) {
    return buildDirectedLayoutGraph(model, {
      reverseEdgeKinds: HIERARCHY_KINDS,
      horizontalGap: 110,
      verticalGap: 120,
    });
  },
};

function validateClassStructure(model: DiagramSemanticModel): DiagramDiagnostic[] {
  model = {
    ...model,
    nodes: model.nodes.map(normalizeClassNode),
    edges: model.edges.map((edge) => ({ ...edge, kind: normalizeRelationKind(edge.kind) })),
  };
  const diagnostics: DiagramDiagnostic[] = [];
  const invalidRelations = model.edges.filter((edge) => !RELATION_KINDS.test(edge.kind)).map((edge) => edge.id);
  if (invalidRelations.length) diagnostics.push(diagnostic(
    "class-invalid-relation",
    "warning",
    "类图包含无法识别的 UML 关系类型",
    invalidRelations,
  ));
  diagnostics.push(...model.nodes.flatMap(validateMembers), ...validateHierarchy(model));
  const invalidNodes = model.nodes.filter((node) => !CLASS_KINDS.test(node.kind)).map((node) => node.id);
  if (invalidNodes.length) diagnostics.push(diagnostic("class-invalid-kind", "warning", "类图包含无法识别的分类器类型", invalidNodes));
  if (hasHierarchyCycle(model.edges)) diagnostics.push(diagnostic(
    "class-inheritance-cycle",
    "error",
    "类的继承或实现关系形成了循环",
  ));
  return diagnostics;
}

function normalizeRelationKind(kind: string): string {
  const normalized = kind.trim().toLowerCase().replace(/[ _]+/g, "-");
  if (normalized === "extends" || normalized === "generalization") return "inheritance";
  if (normalized === "implements") return "realization";
  return normalized;
}

function validateHierarchy(model: DiagramSemanticModel): DiagramDiagnostic[] {
  const nodes = new Map(model.nodes.map((node) => [node.id, node]));
  const diagnostics: DiagramDiagnostic[] = [];
  for (const edge of model.edges) {
    if (!HIERARCHY_KINDS.test(edge.kind)) continue;
    const source = nodes.get(edge.sourceId);
    const target = nodes.get(edge.targetId);
    if (!source || !target) {
      diagnostics.push(diagnostic("class-invalid-hierarchy-endpoint", "error", "继承或实现关系必须连接已定义的分类器", [edge.id]));
      continue;
    }
    if (!edge.directed) diagnostics.push(diagnostic("class-hierarchy-direction", "warning", "继承或实现关系应从子类型指向父类型或接口", [edge.id]));
    const invalidRealization = edge.kind === "realization" && (target.kind !== "interface" || source.kind === "interface");
    const invalidInheritance = edge.kind !== "realization" && (source.kind === "interface") !== (target.kind === "interface");
    const invalidEnum = target.kind === "enum" || (source.kind === "enum" && edge.kind !== "realization");
    if (invalidRealization || invalidInheritance || invalidEnum) {
      diagnostics.push(diagnostic("class-hierarchy-kind-mismatch", "warning", "继承或实现的端点类型不匹配，请检查关系类型和方向", [edge.id]));
    }
  }
  return diagnostics;
}

function hasHierarchyCycle(edges: SemanticEdge[]): boolean {
  const next = new Map<string, string[]>();
  const incoming = new Map<string, number>();
  for (const edge of edges.filter((item) => HIERARCHY_KINDS.test(item.kind))) {
    next.set(edge.sourceId, [...(next.get(edge.sourceId) || []), edge.targetId]);
    if (!incoming.has(edge.sourceId)) incoming.set(edge.sourceId, 0);
    incoming.set(edge.targetId, (incoming.get(edge.targetId) || 0) + 1);
  }
  const queue = [...incoming].filter(([, count]) => count === 0).map(([id]) => id);
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    for (const target of next.get(queue[cursor]) || []) {
      incoming.set(target, incoming.get(target)! - 1);
      if (incoming.get(target) === 0) queue.push(target);
    }
  }
  return queue.length !== incoming.size;
}
