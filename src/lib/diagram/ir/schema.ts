import { z } from "zod";
import { DIAGRAM_KINDS, type DiagramDocument } from "./types";
import { compositionIntentSchema } from "../composition/intent";
import { canvasPresentationSchema, presentationIssues } from "../composition/presentation";
import { moduleLayoutSchema, moduleLayoutIssues } from "../composition/moduleLayout";

const directionSchema = z.enum(["TD", "LR", "BT", "RL"]);
const dataSchema = z.record(z.string(), z.unknown()).optional();
const portSchema = z.object({
  id: z.string().min(1).max(120),
  role: z.enum(["input", "output", "bidirectional"]),
  side: z.enum(["top", "right", "bottom", "left", "auto"]).optional(),
  label: z.string().max(240).optional(),
  locked: z.boolean().optional(),
}).strict();

const nodeSchema = z.object({
  id: z.string().min(1).max(120),
  kind: z.string().min(1).max(80),
  label: z.string().max(1000),
  parentId: z.string().min(1).max(120).optional(),
  description: z.string().max(4000).optional(),
  importance: z.enum(["primary", "secondary", "supporting"]).optional(),
  ports: z.array(portSchema).max(64).optional(),
  data: dataSchema,
}).strict();

const containerSchema = z.object({
  id: z.string().min(1).max(120),
  kind: z.string().min(1).max(80),
  label: z.string().max(1000),
  parentId: z.string().min(1).max(120).optional(),
  data: dataSchema,
}).strict();

const edgeSchema = z.object({
  id: z.string().min(1).max(120),
  kind: z.string().min(1).max(80),
  sourceId: z.string().min(1).max(120),
  targetId: z.string().min(1).max(120),
  sourcePortId: z.string().min(1).max(120).optional(),
  targetPortId: z.string().min(1).max(120).optional(),
  label: z.string().max(1000).optional(),
  directed: z.boolean(),
  importance: z.enum(["primary", "secondary", "supporting"]).optional(),
  data: dataSchema,
}).strict();

const projectionBase = {
  semanticRevision: z.number().int().min(0),
  updatedAt: z.string().datetime(),
};

const diagramDocumentBaseSchema = z.object({
  schemaVersion: z.literal(2),
  id: z.string().min(1).max(120),
  revision: z.number().int().min(0),
  kind: z.enum(DIAGRAM_KINDS),
  supportLevel: z.enum(["experimental", "stable"]),
  intent: z.object({
    moduleLayout: moduleLayoutSchema.optional(),
    userSelectedDirection: z.boolean().optional(),
    canvas: canvasPresentationSchema.optional(),
    composition: compositionIntentSchema.optional(),
    title: z.string().max(1000),
    kind: z.enum(DIAGRAM_KINDS),
    direction: directionSchema,
    detailLevel: z.enum(["overview", "standard", "detailed"]),
    audience: z.string().max(500).optional(),
    emphasis: z.array(z.string().max(500)).max(30).optional(),
    confidence: z.number().min(0).max(1),
    userSelectedKind: z.boolean(),
  }).strict(),
  semantic: z.object({
    nodes: z.array(nodeSchema).max(1000),
    containers: z.array(containerSchema).max(300),
    edges: z.array(edgeSchema).max(3000),
    data: dataSchema,
  }).strict(),
  constraints: z.object({
    direction: directionSchema,
    horizontalGap: z.number().min(0).max(1000),
    verticalGap: z.number().min(0).max(1000),
    containerPadding: z.number().min(0).max(1000),
    locks: z.array(z.object({
      elementId: z.string().min(1).max(120),
      position: z.boolean().optional(),
      size: z.boolean().optional(),
      style: z.boolean().optional(),
      route: z.boolean().optional(),
    }).strict()).max(2000),
    order: z.array(z.string().min(1).max(120)).max(2000).optional(),
  }).strict(),
  projections: z.object({
    excalidraw: z.object({
      ...projectionBase,
      elements: z.array(z.record(z.string(), z.unknown())),
      appState: z.record(z.string(), z.unknown()).optional(),
      files: z.record(z.string(), z.unknown()).optional(),
    }).strict().optional(),
    drawio: z.object({ ...projectionBase, xml: z.string().max(5 * 1024 * 1024) }).strict().optional(),
    mermaid: z.object({
      ...projectionBase,
      code: z.string(),
      lossy: z.boolean(),
      omittedFeatures: z.array(z.string()).optional(),
    }).strict().optional(),
  }).strict(),
  provenance: z.array(z.object({
    id: z.string().min(1).max(120),
    type: z.enum(["user", "file", "link", "knowledge-pack", "model", "search", "migration"]),
    name: z.string().min(1).max(1000),
    sourceId: z.string().max(240).optional(),
    url: z.string().url().optional(),
    accessedAt: z.string().datetime(),
  }).strict()).max(500),
  diagnostics: z.array(z.object({
    code: z.string().min(1).max(120),
    severity: z.enum(["error", "warning", "info"]),
    message: z.string().min(1).max(2000),
    elementIds: z.array(z.string().min(1).max(120)).optional(),
  }).strict()).max(2000),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
}).strict();

export const diagramDocumentSchema = diagramDocumentBaseSchema.superRefine((document, context) => {
  validateReferences(document as DiagramDocument, context);
});

export function parseDiagramDocument(input: unknown): DiagramDocument {
  return diagramDocumentSchema.parse(input) as DiagramDocument;
}

export function safeParseDiagramDocument(input: unknown) {
  return diagramDocumentSchema.safeParse(input);
}

function validateReferences(document: DiagramDocument, context: z.RefinementCtx) {
  if (document.intent.moduleLayout) {
    for (const message of moduleLayoutIssues(document.intent.moduleLayout, document.semantic)) issue(context, ["intent", "moduleLayout"], message);
  }
  if (document.intent.canvas) {
    for (const message of presentationIssues(document.intent.canvas, document.semantic)) issue(context, ["intent", "canvas"], message);
  }
  const nodes = new Map(document.semantic.nodes.map((node) => [node.id, node]));
  const anchorId = document.intent.composition?.anchorId;
  if (anchorId && !nodes.has(anchorId)) {
    issue(context, ["intent", "composition", "anchorId"], "构图中心引用了不存在的节点");
  }
  const containers = new Map(document.semantic.containers.map((container) => [container.id, container]));
  const allElementIds = [...nodes.keys(), ...containers.keys(), ...document.semantic.edges.map((edge) => edge.id)];
  if (new Set(allElementIds).size !== allElementIds.length) {
    issue(context, ["semantic"], "节点、容器和连线 ID 必须全局唯一");
  }

  for (const node of document.semantic.nodes) {
    if (node.parentId && !containers.has(node.parentId)) issue(context, ["semantic", "nodes"], `节点 ${node.id} 的容器不存在`);
    const portIds = (node.ports ?? []).map((port) => port.id);
    if (new Set(portIds).size !== portIds.length) issue(context, ["semantic", "nodes"], `节点 ${node.id} 的端口 ID 重复`);
  }
  for (const container of document.semantic.containers) {
    if (container.parentId && !containers.has(container.parentId)) {
      issue(context, ["semantic", "containers"], `容器 ${container.id} 的父容器不存在`);
    }
    if (hasContainerCycle(container.id, containers)) {
      issue(context, ["semantic", "containers"], `容器 ${container.id} 存在循环嵌套`);
    }
  }
  const connectable = new Set([...nodes.keys(), ...containers.keys()]);
  for (const edge of document.semantic.edges) {
    if (!connectable.has(edge.sourceId) || !connectable.has(edge.targetId)) {
      issue(context, ["semantic", "edges"], `连线 ${edge.id} 存在无效端点`);
    }
    validatePort(edge.sourceId, edge.sourcePortId, nodes, edge.id, "源", context);
    validatePort(edge.targetId, edge.targetPortId, nodes, edge.id, "目标", context);
  }
}

function validatePort(
  nodeId: string,
  portId: string | undefined,
  nodes: Map<string, { ports?: { id: string }[] }>,
  edgeId: string,
  endName: string,
  context: z.RefinementCtx,
) {
  if (!portId) return;
  const node = nodes.get(nodeId);
  if (!node?.ports?.some((port) => port.id === portId)) {
    issue(context, ["semantic", "edges"], `连线 ${edgeId} 的${endName}端口不存在`);
  }
}

function hasContainerCycle(
  startId: string,
  containers: Map<string, { parentId?: string }>,
): boolean {
  const visited = new Set<string>();
  let current: string | undefined = startId;
  while (current) {
    if (visited.has(current)) return true;
    visited.add(current);
    current = containers.get(current)?.parentId;
  }
  return false;
}

function issue(context: z.RefinementCtx, path: (string | number)[], message: string) {
  context.addIssue({ code: z.ZodIssueCode.custom, path, message });
}
