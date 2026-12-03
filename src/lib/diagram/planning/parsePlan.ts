import { createDiagramDocument } from "../ir/factory";
import { createSemanticId } from "../ir/ids";
import { parseDiagramDocument } from "../ir/schema";
import type { DiagramDocument, ProvenanceRecord } from "../ir/types";
import { diagramPlanSchema, type DiagramPlan } from "./planSchema";
import type { IntentAnalysis } from "./types";

export class DiagramPlanParseError extends Error {
  constructor(message: string, readonly details: string[] = []) {
    super(message);
    this.name = "DiagramPlanParseError";
  }
}

export function parseDiagramPlan(raw: string): DiagramPlan {
  const json = extractJsonObject(raw);
  let value: unknown;
  try {
    value = JSON.parse(repairJson(json));
  } catch (error) {
    throw new DiagramPlanParseError(
      "模型返回的绘图计划不是有效 JSON",
      [error instanceof Error ? error.message : String(error)],
    );
  }
  value = canonicalizeContainerDescriptions(value);
  canonicalizeAbsentParents(value);
  canonicalizeHierarchyParents(value);
  const result = diagramPlanSchema.safeParse(value);
  if (!result.success) {
    throw new DiagramPlanParseError(
      "模型返回的绘图计划不符合 Diagram IR 约束",
      result.error.issues.slice(0, 20).map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`),
    );
  }
  return result.data;
}

/** A null optional parent means no containment; never repair a non-null dangling ID. */
function canonicalizeAbsentParents(value: unknown): void {
  if (!isRecord(value)) return;
  for (const collection of [value.nodes, value.containers]) {
    if (!Array.isArray(collection)) continue;
    for (const element of collection) {
      if (isRecord(element) && element.parentId === null) delete element.parentId;
    }
  }
}

/** A redundant node parent can be dropped only when an explicit hierarchy edge already carries it. */
function canonicalizeHierarchyParents(value: unknown): void {
  if (!isRecord(value) || !Array.isArray(value.nodes) || !Array.isArray(value.edges)) return;
  if (value.kind !== "mindmap" && value.kind !== "organization") return;
  const nodes = value.nodes.filter(isRecord);
  const ids = new Set(nodes.map(node => node.id));
  const containers = new Set(Array.isArray(value.containers) ? value.containers.filter(isRecord).map(c => c.id) : []);
  const edges = value.edges.filter(isRecord);
  for (const node of nodes) {
    if (!ids.has(node.parentId) || containers.has(node.parentId) || node.parentId === node.id) continue;
    const parents = edges.filter(edge => edge.kind === "hierarchy" && edge.targetId === node.id && edge.directed !== false);
    if (parents.length === 1 && parents[0].sourceId === node.parentId) delete node.parentId;
  }
}

/** Preserve an otherwise valid plan while keeping the canonical container schema strict. */
function canonicalizeContainerDescriptions(value: unknown): unknown {
  if (!isRecord(value) || !Array.isArray(value.containers)) return value;
  for (const [index, container] of value.containers.entries()) {
    if (!isRecord(container) || !Object.hasOwn(container, "description")) continue;
    if (typeof container.description !== "string") continue;
    if (container.data !== undefined && !isRecord(container.data)) continue;
    const data = container.data ? { ...container.data } : {};
    if (data.description !== undefined && data.description !== container.description) {
      throw new DiagramPlanParseError("容器说明字段存在冲突", [`containers.${index}.description 与 data.description 不一致`]);
    }
    data.description = container.description;
    delete container.description;
    container.data = data;
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function planToDiagramDocument(
  plan: DiagramPlan,
  preliminaryIntent: IntentAnalysis,
  provenance: ProvenanceRecord[] = [],
  now = new Date().toISOString(),
): DiagramDocument {
  const kind = preliminaryIntent.userSelectedKind ? preliminaryIntent.kind : plan.kind;
  const direction = preliminaryIntent.userSelectedDirection ? preliminaryIntent.direction : plan.direction;
  const document = createDiagramDocument({
    title: plan.title,
    kind,
    direction,
    detailLevel: preliminaryIntent.detailLevel || plan.detailLevel,
    userSelectedKind: preliminaryIntent.userSelectedKind,
    now,
  });
  document.intent.confidence = preliminaryIntent.userSelectedKind ? 1 : plan.confidence;
  document.intent.userSelectedDirection = Boolean(preliminaryIntent.userSelectedDirection);
  if (plan.moduleLayout) document.intent.moduleLayout = preliminaryIntent.userSelectedDirection
    ? { ...plan.moduleLayout, arrangement: direction === "LR" || direction === "RL" ? "columns" : "rows",
      regions: plan.moduleLayout.regions }
    : plan.moduleLayout;
  if (plan.canvas) document.intent.canvas = plan.canvas;
  const composition = preliminaryIntent.composition
    ? { ...preliminaryIntent.composition,
      anchorId: preliminaryIntent.composition.anchorId ?? plan.composition?.anchorId }
    : plan.composition ? { ...plan.composition, source: "model" as const } : undefined;
  if (composition) document.intent.composition = composition;
  document.semantic = {
    nodes: plan.nodes,
    containers: plan.containers,
    edges: plan.edges,
  };
  document.provenance = provenance;
  document.diagnostics = plan.assumptions.map((message) => ({
    code: "model-assumption",
    severity: "info",
    message,
  }));
  document.constraints.direction = direction;
  if (composition?.anchorId && !plan.nodes.some(node => node.id === composition.anchorId)) {
    throw new DiagramPlanParseError("构图中心引用了不存在的节点");
  }
  return parseDiagramDocument(document);
}

export function planningSourcesToProvenance(
  sources: { id?: string; type: string; name: string; url?: string }[],
  now = new Date().toISOString(),
): ProvenanceRecord[] {
  return sources.map((source) => ({
    id: source.id || createSemanticId("source"),
    type: source.type === "file" || source.type === "link" || source.type === "search"
      ? source.type
      : "knowledge-pack",
    name: source.name,
    sourceId: source.id,
    url: source.url,
    accessedAt: now,
  }));
}

function extractJsonObject(raw: string): string {
  const unwrapped = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = unwrapped.indexOf("{");
  if (start < 0) throw new DiagramPlanParseError("模型返回中没有 JSON 对象");
  const candidate = unwrapped.slice(start);
  const end = findRootObjectEnd(candidate);
  return end < 0 ? candidate : candidate.slice(0, end + 1);
}

function repairJson(value: string): string {
  const normalized = value
    .replace(/:\s*True\b/g, ": true")
    .replace(/:\s*False\b/g, ": false")
    .replace(/:\s*None\b/g, ": null")
    .replace(/,(\s*[}\]])/g, "$1");
  return closeMissingDelimiters(normalized).replace(/,(\s*[}\]])/g, "$1");
}

function findRootObjectEnd(value: string): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') inString = true;
    else if (character === "{") depth += 1;
    else if (character === "}" && --depth === 0) return index;
  }
  return -1;
}

function closeMissingDelimiters(value: string): string {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (const character of value) {
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') inString = true;
    else if (character === "{" || character === "[") stack.push(character);
    else if (character === "}" || character === "]") {
      const opening = stack.pop();
      if ((character === "}" && opening !== "{") || (character === "]" && opening !== "[")) {
        throw new Error("JSON 结束符不匹配");
      }
    }
  }
  if (inString || escaped) throw new Error("JSON 字符串被截断");
  const closing = stack.reverse().map((opening) => opening === "{" ? "}" : "]").join("");
  return value + closing;
}
