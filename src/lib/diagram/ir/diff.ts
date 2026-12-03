import { z } from "zod";

const id = z.string().min(1).max(120).regex(/^[a-zA-Z0-9_-]+$/);
const importance = z.enum(["primary", "secondary", "supporting"]);
const node = z.object({
  id,
  kind: z.string().min(1).max(80),
  label: z.string().min(1).max(1000),
  parentId: id.optional(),
  description: z.string().max(4000).optional(),
  importance: importance.optional(),
  data: z.record(z.string(), z.unknown()).optional(),
}).strict();
const container = z.object({
  id,
  kind: z.string().min(1).max(80),
  label: z.string().min(1).max(1000),
  parentId: id.optional(),
  data: z.record(z.string(), z.unknown()).optional(),
}).strict();
const edge = z.object({
  id,
  kind: z.string().min(1).max(80),
  sourceId: id,
  targetId: id,
  label: z.string().max(1000).optional(),
  directed: z.boolean(),
  importance: importance.optional(),
  data: z.record(z.string(), z.unknown()).optional(),
}).strict();

export const diagramDiffSchema = z.object({
  operations: z.array(z.discriminatedUnion("op", [
    z.object({ op: z.literal("add-node"), node }).strict(),
    z.object({
      op: z.literal("update-node"), id,
      changes: node.omit({ id: true }).partial().extend({ parentId: id.nullable().optional() }).strict(),
    }).strict(),
    z.object({ op: z.literal("remove-node"), id }).strict(),
    z.object({ op: z.literal("add-container"), container }).strict(),
    z.object({
      op: z.literal("update-container"), id,
      changes: container.omit({ id: true }).partial().extend({ parentId: id.nullable().optional() }).strict(),
    }).strict(),
    z.object({
      op: z.literal("remove-container"), id,
      childStrategy: z.enum(["reparent", "remove-descendants"]),
    }).strict(),
    z.object({ op: z.literal("add-edge"), edge }).strict(),
    z.object({ op: z.literal("update-edge"), id, changes: edge.omit({ id: true }).partial().strict() }).strict(),
    z.object({ op: z.literal("remove-edge"), id }).strict(),
    z.object({ op: z.literal("set-order"), ids: z.array(id).max(200) }).strict(),
  ])).min(1).max(100),
  summary: z.string().max(1000).optional(),
}).strict();

export type DiagramSemanticDiff = z.infer<typeof diagramDiffSchema>;
export type DiagramSemanticOperation = DiagramSemanticDiff["operations"][number];

export class DiagramDiffScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DiagramDiffScopeError";
  }
}

export function parseDiagramDiff(raw: unknown): DiagramSemanticDiff {
  if (typeof raw !== "string") return diagramDiffSchema.parse(raw);
  const value = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return diagramDiffSchema.parse(JSON.parse(value));
}

export function assertDiagramDiffScope(diff: DiagramSemanticDiff, scopeIds: string[]): void {
  const allowed = new Set(scopeIds);
  for (const operation of diff.operations) {
    if ("id" in operation && !allowed.has(operation.id)) throw new DiagramDiffScopeError(`语义操作超出选区：${operation.id}`);
    if (operation.op === "set-order" && operation.ids.some((id) => !allowed.has(id))) throw new DiagramDiffScopeError("排序操作超出选区");
    if (operation.op === "add-node") {
      if (!operation.node.parentId || !allowed.has(operation.node.parentId)) throw new DiagramDiffScopeError("新增节点必须位于选中的容器内");
      allowed.add(operation.node.id);
    }
    if (operation.op === "add-container") {
      if (!operation.container.parentId || !allowed.has(operation.container.parentId)) throw new DiagramDiffScopeError("新增容器必须位于选中的容器内");
      allowed.add(operation.container.id);
    }
    if (operation.op === "add-edge") {
      if (!allowed.has(operation.edge.sourceId) || !allowed.has(operation.edge.targetId)) throw new DiagramDiffScopeError("新增关系端点超出选区");
      allowed.add(operation.edge.id);
    }
  }
}
