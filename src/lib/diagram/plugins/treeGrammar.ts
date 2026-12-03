import type { DiagramDiagnostic, DiagramKind, DiagramSemanticModel } from "../ir/types";
import { evaluateSemanticQuality, normalizeSemanticModel } from "../planning/semanticQuality";
import { genericSemanticSchema } from "./generic";
import { buildDirectedLayoutGraph } from "./layoutHints";
import { diagnostic } from "./shared";
import type { DiagramKindPlugin } from "./types";
import { canLayoutTree, describeRootedTree, layoutTree } from "../layout/treeLayout";

export function createTreePlugin(kind: Extract<DiagramKind, "mindmap" | "organization">): DiagramKindPlugin {
  return {
    kind,
    supportLevel: "experimental",
    semanticSchema: genericSemanticSchema,
    normalize(input) {
      const parsed = genericSemanticSchema.safeParse(input);
      if (!parsed.success) return { nodes: [], containers: [], edges: [] };
      const model = normalizeSemanticModel(parsed.data);
      return { ...model, edges: model.edges.map((edge) => ({ ...edge, kind: "hierarchy", directed: true })) };
    },
    validate(model) {
      return [...evaluateSemanticQuality(model), ...validateTree(model, kind)];
    },
    buildLayoutGraph(model) {
      const hints = buildDirectedLayoutGraph(model);
      const ordered = model.nodes.map((node, index) => ({ id: node.id,
        order: typeof node.data?.order === "number" && Number.isFinite(node.data.order) ? node.data.order : index }));
      const tree = describeRootedTree(ordered, model.edges);
      if (!tree) return hints;
      const readingOrder = new Map(tree.order.map((id, index) => [id, index]));
      return { ...hints, primaryBackbone: [], children: hints.children.map(child => ({
        ...child, rank: tree.depth.get(child.id), order: readingOrder.get(child.id) ?? child.order,
        backboneIndex: undefined,
      })) };
    },
    canLayout: canLayoutTree,
    layout: layoutTree,
  };
}

function validateTree(model: DiagramSemanticModel, kind: string): DiagramDiagnostic[] {
  const diagnostics: DiagramDiagnostic[] = [];
  const members = [...model.nodes, ...model.containers];
  const incoming = new Map(members.map((node) => [node.id, 0]));
  for (const edge of model.edges) {
    if (incoming.has(edge.targetId)) incoming.set(edge.targetId, incoming.get(edge.targetId)! + 1);
  }
  const roots = [...incoming].filter(([, count]) => count === 0).map(([id]) => id);
  const multipleParents = [...incoming].filter(([, count]) => count > 1).map(([id]) => id);
  if (roots.length !== 1) diagnostics.push(diagnostic(
    `${kind}-invalid-root`,
    "warning",
    "树形图应有且仅有一个根节点",
    roots,
  ));
  if (multipleParents.length) diagnostics.push(diagnostic(
    `${kind}-multiple-parents`,
    "warning",
    "树形节点不能同时属于多个父节点",
    multipleParents,
  ));
  if (hasCycle(model)) diagnostics.push(diagnostic(`${kind}-cycle`, "error", "树形层级中不能存在循环"));
  if (members.length > 0 && model.edges.length !== members.length - 1) diagnostics.push(diagnostic(
    `${kind}-invalid-edge-count`,
    "warning",
    "严格树结构的关系数量应为节点数量减一",
  ));
  return diagnostics;
}

function hasCycle(model: DiagramSemanticModel): boolean {
  const next = new Map<string, string[]>();
  for (const edge of model.edges) next.set(edge.sourceId, [...(next.get(edge.sourceId) || []), edge.targetId]);
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): boolean => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    if ((next.get(id) || []).some(visit)) return true;
    visiting.delete(id);
    visited.add(id);
    return false;
  };
  return [...model.nodes, ...model.containers].some((node) => visit(node.id));
}
