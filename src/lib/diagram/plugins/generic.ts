import { z } from "zod";
import type { DiagramSemanticModel } from "../ir/types";
import { evaluateSemanticQuality, normalizeSemanticModel } from "../planning/semanticQuality";
import type { DiagramKindPlugin } from "./types";

export const genericSemanticSchema = z.object({
  nodes: z.array(z.object({
    id: z.string().min(1),
    kind: z.string().min(1),
    label: z.string(),
    parentId: z.string().optional(),
    description: z.string().optional(),
    importance: z.enum(["primary", "secondary", "supporting"]).optional(),
    ports: z.array(z.any()).optional(),
    data: z.record(z.string(), z.unknown()).optional(),
  }).passthrough()),
  containers: z.array(z.object({
    id: z.string().min(1),
    kind: z.string().min(1),
    label: z.string(),
    parentId: z.string().optional(),
    data: z.record(z.string(), z.unknown()).optional(),
  }).passthrough()),
  edges: z.array(z.object({
    id: z.string().min(1),
    kind: z.string().min(1),
    sourceId: z.string().min(1),
    targetId: z.string().min(1),
    directed: z.boolean(),
  }).passthrough()),
  data: z.record(z.string(), z.unknown()).optional(),
}).passthrough() as z.ZodType<DiagramSemanticModel>;

export const genericDiagramPlugin: DiagramKindPlugin = {
  kind: "generic",
  supportLevel: "experimental",
  semanticSchema: genericSemanticSchema,
  normalize(input) {
    const parsed = genericSemanticSchema.safeParse(input);
    return parsed.success
      ? normalizeSemanticModel(parsed.data)
      : { nodes: [], containers: [], edges: [] };
  },
  validate(model) {
    return evaluateSemanticQuality(model);
  },
  buildLayoutGraph: buildGenericLayoutGraph,
};

export function buildGenericLayoutGraph(model: DiagramSemanticModel) {
  return {
    id: "root",
    children: [
      ...model.containers.map((container, order) => ({ id: container.id, parentId: container.parentId, order })),
      ...model.nodes.map((node, index) => ({
        id: node.id,
        parentId: node.parentId,
        order: model.containers.length + index,
      })),
    ],
    edges: model.edges.map((edge) => ({
      id: edge.id,
      sourceId: edge.sourceId,
      targetId: edge.targetId,
      routingPriority: importancePriority(edge.importance),
    })),
    primaryBackbone: [],
  };
}

function importancePriority(importance: "primary" | "secondary" | "supporting" | undefined): number {
  return importance === "primary" ? 100 : importance === "supporting" ? 10 : 50;
}
