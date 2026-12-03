import type { DiagramDiagnostic, DiagramSemanticModel, SemanticEdge, SemanticNode } from "../../ir/types";
import { evaluateSemanticQuality, normalizeSemanticModel } from "../../planning/semanticQuality";
import { genericSemanticSchema } from "../generic";
import { buildRelationshipLayoutGraph } from "../layoutHints";
import { diagnostic } from "../shared";
import type { DiagramKindPlugin } from "../types";

const RELATION_KINDS = /^(?:relationship|identifying|non-identifying|one-to-one|one-to-many|many-to-many)$/i;

export const erDiagramPlugin: DiagramKindPlugin = {
  kind: "er",
  supportLevel: "experimental",
  semanticSchema: genericSemanticSchema,
  normalize(input) {
    const parsed = genericSemanticSchema.safeParse(input);
    if (!parsed.success) return { nodes: [], containers: [], edges: [] };
    const model = normalizeSemanticModel(parsed.data);
    return {
      ...model,
      nodes: model.nodes.map(normalizeEntity),
      edges: model.edges.map(normalizeRelationship),
    };
  },
  validate(model) {
    return [...evaluateSemanticQuality(model), ...validateErStructure(model)];
  },
  buildLayoutGraph: buildRelationshipLayoutGraph,
};

function normalizeEntity(node: SemanticNode): SemanticNode {
  const source = node.data?.fields || node.data?.columns || node.data?.attributes;
  const fields = Array.isArray(source) ? source.map(normalizeField) : [];
  return { ...node, kind: "entity", data: { ...node.data, fields } };
}

function normalizeField(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object") {
    const field = value as Record<string, unknown>;
    return {
      ...field,
      name: String(field.name || field.label || "field").trim(),
      type: field.type ? String(field.type).trim() : undefined,
      primaryKey: flag(field.primaryKey ?? field.pk),
      foreignKey: flag(field.foreignKey ?? field.fk),
      nullable: field.nullable === undefined ? undefined : flag(field.nullable),
    };
  }
  const text = String(value).trim();
  const markers = text.match(/^(?:(?:PK|FK)\s+)+/i)?.[0] || "";
  const match = text.slice(markers.length).match(/^([^:]+?)(?:\s*:\s*(.+))?$/i);
  return {
    name: match?.[1]?.trim() || text || "field",
    type: match?.[2]?.trim() || undefined,
    primaryKey: /\bPK\b/i.test(markers),
    foreignKey: /\bFK\b/i.test(markers),
  };
}

function normalizeRelationship(edge: SemanticEdge): SemanticEdge {
  const data = edge.data || {};
  const kind = normalizeRelationKind(edge.kind);
  const inferred = cardinalityFromKind(kind);
  const source = normalizeCardinality(data.sourceCardinality ?? data.fromCardinality ?? inferred?.[0]);
  const target = normalizeCardinality(data.targetCardinality ?? data.toCardinality ?? inferred?.[1]);
  return {
    ...edge,
    kind,
    directed: false,
    label: edge.label || (source && target ? `${source} — ${target}` : undefined),
    data: { ...data, sourceCardinality: source, targetCardinality: target },
  };
}

function validateErStructure(model: DiagramSemanticModel): DiagramDiagnostic[] {
  const diagnostics: DiagramDiagnostic[] = [];
  const withoutFields = model.nodes.filter((node) => !Array.isArray(node.data?.fields) || node.data.fields.length === 0);
  if (withoutFields.length) diagnostics.push(diagnostic(
    "er-missing-fields",
    "warning",
    "ER 实体缺少可编辑字段定义",
    withoutFields.map((node) => node.id),
  ));
  const duplicateFields = model.nodes.filter(hasDuplicateFields).map((node) => node.id);
  if (duplicateFields.length) diagnostics.push(diagnostic(
    "er-duplicate-field",
    "warning",
    "ER 实体中存在重复字段",
    duplicateFields,
  ));
  const missingCardinality = model.edges.filter((edge) => !hasCardinality(edge)).map((edge) => edge.id);
  if (missingCardinality.length) diagnostics.push(diagnostic(
    "er-missing-cardinality",
    "warning",
    "ER 关系缺少两端基数",
    missingCardinality,
  ));
  const invalidRelations = model.edges.filter((edge) => !RELATION_KINDS.test(edge.kind)).map((edge) => edge.id);
  const invalidCardinality = model.edges.filter((edge) => [edge.data?.sourceCardinality, edge.data?.targetCardinality]
    .some((value) => value !== undefined && !/^(?:1|1\.\.1|0\.\.1|[01]\.\.\*)$/.test(normalizeCardinality(value) || "")));
  if (invalidCardinality.length) diagnostics.push(diagnostic(
    "er-invalid-cardinality", "warning", "ER 关系的基数无法识别", invalidCardinality.map((edge) => edge.id),
  ));
  if (invalidRelations.length) diagnostics.push(diagnostic(
    "er-invalid-relation",
    "warning",
    "ER 图包含无法识别的关系类型",
    invalidRelations,
  ));
  return diagnostics;
}

function normalizeRelationKind(kind: string): string {
  const normalized = kind.trim().toLowerCase().replace(/[ _]+/g, "-");
  if (/^(?:1:n|1-to-many|one-many)$/.test(normalized)) return "one-to-many";
  if (/^(?:n:m|many-many)$/.test(normalized)) return "many-to-many";
  if (/^(?:1:1|one-one)$/.test(normalized)) return "one-to-one";
  if (normalized === "association") return "relationship";
  return normalized;
}

function cardinalityFromKind(kind: string): [string, string] | undefined {
  if (kind === "one-to-one") return ["1", "1"];
  if (kind === "one-to-many") return ["1", "0..*"];
  if (kind === "many-to-many") return ["0..*", "0..*"];
  return undefined;
}

function normalizeCardinality(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const normalized = String(value).trim().toLowerCase();
  return ({ one: "1", many: "0..*", "one-or-more": "1..*", optional: "0..1",
    "*": "0..*", n: "0..*", m: "0..*", "0..n": "0..*", "1..n": "1..*" } as Record<string, string>)[normalized]
    || String(value).trim();
}

function hasDuplicateFields(node: SemanticNode): boolean {
  const fields = Array.isArray(node.data?.fields) ? node.data.fields : [];
  const names = fields.map((field) => String((field as Record<string, unknown>).name || "").toLowerCase());
  return new Set(names).size !== names.length;
}

function hasCardinality(edge: SemanticEdge): boolean {
  return Boolean(edge.data?.sourceCardinality && edge.data?.targetCardinality)
    || /(?:0|1|n|m|\*)\s*(?:\.\.|:|—|-)/i.test(edge.label || "");
}

function flag(value: unknown): boolean {
  return value === true || value === 1 || (typeof value === "string" && /^(true|1)$/i.test(value.trim()));
}
