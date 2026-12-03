import { z } from "zod";
import { DIAGRAM_KINDS } from "../ir/types";
import { compositionIntentSchema } from "../composition/intent";
import { canvasPresentationSchema, presentationIssues } from "../composition/presentation";
import { moduleLayoutSchema, moduleLayoutIssues } from "../composition/moduleLayout";

const idSchema = z.string().min(1).max(120).regex(/^[a-zA-Z0-9_-]+$/, "ID 只能包含字母、数字、下划线和连字符");
const portSchema = z.object({
  id: idSchema,
  role: z.enum(["input", "output", "bidirectional"]),
  side: z.enum(["top", "right", "bottom", "left", "auto"]).optional(),
  label: z.string().max(240).optional(),
}).strict();

const planNodeSchema = z.object({
  id: idSchema,
  kind: z.string().min(1).max(80),
  label: z.string().min(1).max(1000),
  parentId: idSchema.optional(),
  description: z.string().max(4000).optional(),
  importance: z.enum(["primary", "secondary", "supporting"]).optional(),
  ports: z.array(portSchema).max(64).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
}).strict();

const planContainerSchema = z.object({
  id: idSchema,
  kind: z.string().min(1).max(80),
  label: z.string().min(1).max(1000),
  parentId: idSchema.optional(),
  data: z.record(z.string(), z.unknown()).optional(),
}).strict();

const planEdgeSchema = z.object({
  id: idSchema,
  kind: z.string().min(1).max(80),
  sourceId: idSchema,
  targetId: idSchema,
  sourcePortId: idSchema.optional(),
  targetPortId: idSchema.optional(),
  label: z.string().max(1000).optional(),
  directed: z.boolean().default(true),
  importance: z.enum(["primary", "secondary", "supporting"]).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
}).strict();

const diagramPlanBaseSchema = z.object({
  moduleLayout: moduleLayoutSchema.optional(),
  canvas: canvasPresentationSchema.optional(),
  composition: compositionIntentSchema.omit({ source: true }).extend({ anchorId: idSchema }).optional(),
  title: z.string().min(1).max(1000),
  kind: z.enum(DIAGRAM_KINDS),
  direction: z.enum(["TD", "LR", "BT", "RL"]),
  detailLevel: z.enum(["overview", "standard", "detailed"]),
  confidence: z.number().min(0).max(1),
  nodes: z.array(planNodeSchema).min(1).max(200),
  containers: z.array(planContainerSchema).max(80).default([]),
  edges: z.array(planEdgeSchema).max(600).default([]),
  assumptions: z.array(z.string().min(1).max(1000)).max(30).default([]),
}).strict();

export const diagramPlanSchema = diagramPlanBaseSchema.superRefine((plan, context) => {
  if (plan.moduleLayout) {
    for (const message of moduleLayoutIssues(plan.moduleLayout, plan)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["moduleLayout"], message });
  }
  if (plan.canvas) {
    for (const message of presentationIssues(plan.canvas, plan)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["canvas"], message });
    }
  }
  if (plan.composition?.anchorId && !plan.nodes.some(node => node.id === plan.composition?.anchorId)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["composition", "anchorId"], message: "构图中心引用了不存在的节点" });
  }
  const ids = [...plan.nodes.map((node) => node.id), ...plan.containers.map((container) => container.id), ...plan.edges.map((edge) => edge.id)];
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "节点、容器和连线 ID 必须全局唯一" });
  }
  const containers = new Set(plan.containers.map((container) => container.id));
  const connectable = new Set([...plan.nodes.map((node) => node.id), ...containers]);
  for (const node of plan.nodes) {
    if (node.parentId && !containers.has(node.parentId)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: `节点 ${node.id} 的容器不存在` });
    }
  }
  for (const container of plan.containers) {
    if (container.parentId && !containers.has(container.parentId)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: `容器 ${container.id} 的父容器不存在` });
    }
  }
  for (const edge of plan.edges) {
    if (!connectable.has(edge.sourceId) || !connectable.has(edge.targetId)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: `连线 ${edge.id} 存在无效端点` });
    }
  }
});

export type DiagramPlan = z.infer<typeof diagramPlanBaseSchema>;
