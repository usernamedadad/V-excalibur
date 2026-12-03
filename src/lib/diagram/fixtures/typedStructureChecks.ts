import type { DiagramDocument, SemanticNode } from "../ir/types";
import { diagramPluginRegistry } from "../plugins/registry";
import { safeParseDiagramDocument } from "../ir/schema";
import type { TypedQualityCriteria } from "./typedQualityCriteria";

export interface QualityCheck {
  code: string;
  passed: boolean;
  elementIds: string[];
}

export function checkStructure(document: DiagramDocument, criteria: TypedQualityCriteria): QualityCheck[] {
  const { nodes, edges, containers } = document.semantic;
  const schema = safeParseDiagramDocument(document);
  const ids = [...nodes, ...edges, ...containers].map((element) => element.id);
  const diagnostics = diagramPluginRegistry.get(document.kind).validate(document.semantic);
  const blocking = diagnostics.filter((item) => item.severity === "error"
    || (/^(class-|er-|sequence-|mindmap-|network-)/.test(item.code) && item.severity === "warning"));
  const checks: QualityCheck[] = [
    { code: "document-schema-and-references", passed: schema.success && new Set(ids).size === ids.length, elementIds: [] },
    { code: "nonempty-diagram", passed: nodes.length > 0, elementIds: [] },
    ...blocking.map((item) => ({ code: item.code, passed: false, elementIds: item.elementIds || [] })),
  ];
  if (document.kind === "class" && criteria.requireTypedMembers) {
    checks.push(checkNodes("class-typed-members", nodes, hasTypedMembers));
  }
  if (document.kind === "er") {
    checks.push(checkNodes("er-structured-fields", nodes, (node) => {
      const fields = members(node, "fields");
      return fields.length > 0 && fields.every((field) => named(field) && text(field.type));
    }));
    if (criteria.requirePrimaryKeys) checks.push(checkNodes("er-primary-keys", nodes,
      (node) => members(node, "fields").some((field) => field.primaryKey === true)));
    checks.push({ code: "er-structured-cardinality", passed: edges.every((edge) =>
      cardinality(edge.data?.sourceCardinality) && cardinality(edge.data?.targetCardinality)), elementIds: edges
      .filter((edge) => !cardinality(edge.data?.sourceCardinality) || !cardinality(edge.data?.targetCardinality)).map((edge) => edge.id) });
  }
  if (document.kind === "sequence") checks.push({ code: "sequence-directed-messages",
    passed: edges.every((edge) => edge.directed), elementIds: edges.filter((edge) => !edge.directed).map((edge) => edge.id) });
  if (document.kind === "mindmap") checks.push({ code: "mindmap-directed-hierarchy",
    passed: edges.every((edge) => edge.directed && edge.kind === "hierarchy"),
    elementIds: edges.filter((edge) => !edge.directed || edge.kind !== "hierarchy").map((edge) => edge.id) });
  const componentLimit = document.kind === "mindmap" ? 1 : criteria.maxConnectedComponents;
  if (componentLimit !== undefined) checks.push({ code: "connected-components",
    passed: countComponents(document) <= componentLimit, elementIds: [] });
  return checks;
}

function checkNodes(code: string, nodes: SemanticNode[], predicate: (node: SemanticNode) => boolean): QualityCheck {
  const invalid = nodes.filter((node) => !predicate(node)).map((node) => node.id);
  return { code, passed: invalid.length === 0, elementIds: invalid };
}

export function members(node: SemanticNode, key: string): Record<string, unknown>[] {
  const values = node.data?.[key];
  if (!Array.isArray(values)) return [];
  // Keep malformed entries visible to the checker instead of silently filtering them.
  return values.map((value) => value && typeof value === "object" && !Array.isArray(value) ? value : {});
}

function hasTypedMembers(node: SemanticNode): boolean {
  const attributes = members(node, "attributes");
  const methods = members(node, "methods");
  if (!attributes.length && !methods.length) return false;
  return attributes.every((member) => named(member) && text(member.type))
    && methods.every((method) => {
      const params = method.parameters ?? method.params;
      const returnTypePresent = text(method.returnType) || method.name === node.label;
      return named(method) && returnTypePresent && Array.isArray(params)
        && params.every((param) => param && typeof param === "object" && named(param) && text(param.type));
    });
}

function named(value: Record<string, unknown>): boolean { return text(value.name); }
function text(value: unknown): boolean { return typeof value === "string" && value.trim().length > 0; }
function cardinality(value: unknown): boolean {
  return typeof value === "string" && /^(?:1|1\.\.1|0\.\.1|[01]\.\.\*)$/.test(value);
}

function countComponents(document: DiagramDocument): number {
  const adjacency = new Map([...document.semantic.nodes, ...document.semantic.containers].map((node) => [node.id, [] as string[]]));
  for (const edge of document.semantic.edges) {
    adjacency.get(edge.sourceId)?.push(edge.targetId);
    adjacency.get(edge.targetId)?.push(edge.sourceId);
  }
  const visited = new Set<string>();
  let count = 0;
  // Containment is not a network link. An empty/isolated container is checked elsewhere.
  for (const node of document.semantic.nodes) {
    if (visited.has(node.id)) continue;
    count += 1;
    const queue = [node.id];
    visited.add(node.id);
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      for (const id of adjacency.get(queue[cursor]) || []) {
        if (visited.has(id)) continue;
        visited.add(id);
        queue.push(id);
      }
    }
  }
  return count;
}
