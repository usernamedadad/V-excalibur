import type { DiagramDiagnostic, DiagramSemanticModel, SemanticEdge } from "../../ir/types";
import type { LayoutEdge, LayoutGraph, LayoutNode } from "../../layout/types";
import { measureTextBlock } from "../../layout/textMetrics";
import { evaluateSemanticQuality, normalizeSemanticModel } from "../../planning/semanticQuality";
import { genericSemanticSchema } from "../generic";
import { diagnostic } from "../shared";
import type { DiagramKindPlugin } from "../types";
import { matchMessageReturns, messageOrder, orderMessages } from "./messages";

const MESSAGE_KINDS = /^(?:call|return|async|create|destroy|message)$/i;
const PARTICIPANT_GAP = 150;
const MESSAGE_GAP = 64;

export const sequenceDiagramPlugin: DiagramKindPlugin = {
  kind: "sequence",
  supportLevel: "experimental",
  semanticSchema: genericSemanticSchema,
  normalize(input) {
    const parsed = genericSemanticSchema.safeParse(input);
    if (!parsed.success) return { nodes: [], containers: [], edges: [] };
    const model = normalizeSemanticModel(parsed.data);
    const edges = assignMessageOrders(model.edges);
    return {
      ...model,
      nodes: model.nodes.map((node) => ({ ...node, kind: /actor/i.test(node.kind) ? "actor" : "participant" })),
      edges: edges.map((edge) => ({
        ...edge,
        kind: normalizeMessageKind(edge.kind),
        directed: true,
      })).sort((left, right) => Number(left.data?.order) - Number(right.data?.order)),
    };
  },
  validate(model) {
    const orders = new Map(model.edges.map((edge) => [edge.id, messageOrder(edge.data?.order)]));
    const quality = evaluateSemanticQuality(model).filter((item) => {
      if (item.code !== "semantic-duplicate-relation") return true;
      const values = item.elementIds?.map((id) => orders.get(id)) ?? [];
      return values.some((value) => value === undefined) || new Set(values).size !== values.length;
    });
    return [...quality, ...validateSequence(model)];
  },
  buildLayoutGraph(model) {
    return {
      id: "root",
      children: model.nodes.map((node, index) => ({
        id: node.id,
        parentId: node.parentId,
        order: participantOrder(node.data?.order, index),
      })),
      edges: model.edges.map((edge, index) => ({
        id: edge.id,
        sourceId: edge.sourceId,
        targetId: edge.targetId,
        routingPriority: 200 - Math.min(index, 100),
      })),
      primaryBackbone: [],
      horizontalGap: PARTICIPANT_GAP,
      verticalGap: MESSAGE_GAP,
    };
  },
  layout: layoutSequenceDiagram,
};

export function layoutSequenceDiagram(graph: LayoutGraph): LayoutGraph {
  const participants = [...graph.nodes].sort((left, right) => left.order - right.order);
  const indexes = new Map(participants.map((node, index) => [node.id, index]));
  const gap = Math.max(PARTICIPANT_GAP, graph.horizontalGap);
  const messageGap = Math.max(MESSAGE_GAP, graph.verticalGap);
  const top = 40;
  let cursorX = 40;
  const positioned = new Map<string, LayoutNode>();
  for (const participant of participants) {
    cursorX = participantLeft(participant, graph.edges, indexes, positioned, cursorX);
    const next = participant.positionLocked ? participant : { ...participant, x: cursorX, y: top };
    positioned.set(next.id, next);
    cursorX = Math.max(cursorX, next.x + next.width + gap);
  }
  const nodes = graph.nodes.map((node) => positioned.get(node.id)!);
  const participantBottom = Math.max(...nodes.map((node) => node.y + node.height), top + 64);
  const orderedEdges = orderMessages(graph.edges);
  const routed = new Map<string, LayoutEdge>();
  let previousBottom = participantBottom;
  orderedEdges.forEach((edge) => {
    const source = positioned.get(edge.sourceId);
    const target = positioned.get(edge.targetId);
    const label = measureMessageLabel(edge.label);
    const y = previousBottom + Math.max(messageGap, (label?.height ?? 0) + 24);
    const points = source && target ? messagePoints(source, target, y, label?.width) : [];
    previousBottom = points.at(-1)?.y ?? y;
    routed.set(edge.id, {
      ...edge,
      points,
      routeLocked: true,
      labelBounds: messageLabelBounds(label, points, y),
    });
  });
  const edges = graph.edges.map((edge) => routed.get(edge.id)!);
  const width = Math.max(40, ...nodes.map((node) => node.x + node.width + 40),
    ...edges.flatMap((edge) => edge.points.map((point) => point.x + 40)),
    ...edges.map((edge) => edge.labelBounds ? edge.labelBounds.x + edge.labelBounds.width + 40 : 0));
  const height = previousBottom + 100;
  return {
    ...graph,
    width,
    height,
    nodes,
    edges,
    metadata: { ...graph.metadata, engine: "specialized", engineVersion: "sequence-v1", durationMs: 0 },
  };
}

function validateSequence(model: DiagramSemanticModel): DiagramDiagnostic[] {
  const diagnostics: DiagramDiagnostic[] = [];
  if (model.nodes.length < 1) diagnostics.push(diagnostic(
    "sequence-missing-participants",
    "warning",
    "时序图至少需要一个参与者",
  ));
  const invalidKinds = model.edges.filter((edge) => !MESSAGE_KINDS.test(edge.kind)).map((edge) => edge.id);
  if (invalidKinds.length) diagnostics.push(diagnostic("sequence-invalid-message", "warning", "存在无法识别的消息类型", invalidKinds));
  const orders = model.edges.map((edge) => messageOrder(edge.data?.order)).filter((order) => order !== undefined);
  if (orders.length !== model.edges.length || new Set(orders).size !== orders.length) diagnostics.push(diagnostic(
    "sequence-invalid-order",
    "warning",
    "时序消息必须具有唯一且有效的顺序",
  ));
  const matchedReturns = new Set([...matchMessageReturns(orderMessages(model.edges)).values()].map((edge) => edge.id));
  const unmatchedReturns = model.edges.filter((edge) => edge.kind.toLowerCase() === "return" && !matchedReturns.has(edge.id));
  if (unmatchedReturns.length) diagnostics.push(diagnostic(
    "sequence-unmatched-return",
    "warning",
    "返回消息缺少对应的先前调用",
    unmatchedReturns.map((edge) => edge.id),
  ));
  return diagnostics;
}

function normalizeMessageKind(kind: string): string {
  const normalized = kind.trim().toLowerCase();
  if (/response|reply|响应|返回/.test(normalized)) return "return";
  if (/asynchronous|异步/.test(normalized)) return "async";
  if (/request|invoke|调用|请求/.test(normalized)) return "call";
  return normalized;
}

function assignMessageOrders(edges: SemanticEdge[]): SemanticEdge[] {
  const used = new Set(edges.map((edge) => messageOrder(edge.data?.order)).filter((order) => order !== undefined));
  let next = 1;
  return edges.map((edge) => {
    const existing = messageOrder(edge.data?.order);
    if (existing !== undefined) return edge;
    while (used.has(next)) next += 1;
    const order = next;
    used.add(order);
    next += 1;
    return { ...edge, data: { ...edge.data, order } };
  });
}

function participantOrder(value: unknown, fallback: number): number {
  return messageOrder(value) ?? fallback;
}

function measureMessageLabel(label?: string) {
  if (!label) return undefined;
  const measured = measureTextBlock(label, { fontSize: 14 });
  return { width: Math.max(48, Math.ceil(measured.width) + 16), height: Math.ceil(measured.height) };
}

function participantLeft(
  participant: LayoutNode,
  edges: LayoutEdge[],
  indexes: Map<string, number>,
  positioned: Map<string, LayoutNode>,
  initialX: number,
) {
  let x = initialX;
  const index = indexes.get(participant.id)!;
  for (const edge of edges) {
    const sourceIndex = indexes.get(edge.sourceId);
    const targetIndex = indexes.get(edge.targetId);
    if (sourceIndex === undefined || targetIndex === undefined) continue;
    const self = sourceIndex === targetIndex;
    const rightIndex = self ? sourceIndex + 1 : Math.max(sourceIndex, targetIndex);
    if (rightIndex !== index) continue;
    const leftId = sourceIndex <= targetIndex ? edge.sourceId : edge.targetId;
    const left = positioned.get(leftId);
    if (!left) continue;
    const labelWidth = measureMessageLabel(edge.label)?.width ?? 0;
    const distance = self ? Math.max(70, labelWidth + 24) + 24 : labelWidth + 32;
    x = Math.max(x, left.x + left.width / 2 + distance - participant.width / 2);
  }
  return x;
}

function messagePoints(source: LayoutNode, target: LayoutNode, y: number, labelWidth = 0) {
  const sourceX = source.x + source.width / 2;
  const targetX = target.x + target.width / 2;
  if (source.id !== target.id) return [{ x: sourceX, y }, { x: targetX, y }];
  const loopX = sourceX + Math.max(70, labelWidth + 24);
  return [{ x: sourceX, y }, { x: loopX, y }, { x: loopX, y: y + 30 }, { x: sourceX, y: y + 30 }];
}

function messageLabelBounds(label: ReturnType<typeof measureMessageLabel>, points: { x: number; y: number }[], y: number) {
  if (!label || points.length < 2) return undefined;
  const minX = Math.min(...points.map((point) => point.x));
  const maxX = Math.max(...points.map((point) => point.x));
  return { x: (minX + maxX - label.width) / 2, y: y - label.height - 8, ...label };
}
