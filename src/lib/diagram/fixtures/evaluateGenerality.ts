import type { DiagramDocument } from "../ir/types";
import type { LayoutGraph } from "../layout/types";
import type { QualityReport } from "../quality/types";
import { evaluateSemanticQuality } from "../planning/semanticQuality";
import type { GenerationFixture } from "./types";

export interface GeneralityEvaluation {
  fixtureId: string;
  conceptRecall: number;
  relationRecall: number;
  isolatedNodeRate: number;
  placeholderLabelRate: number;
  primaryBackboneCoverage: number;
  geometryHardErrors: number;
  passed: boolean;
  missingConcepts: string[];
  missingRelations: [string, string][];
}

export interface GeneralityBenchmarkSummary {
  caseCount: number;
  passRate: number;
  averageConceptRecall: number;
  averageRelationRecall: number;
  averagePrimaryBackboneCoverage: number;
  averageIsolatedNodeRate: number;
  totalGeometryHardErrors: number;
}

export function evaluateGeneralityResult(
  fixture: GenerationFixture,
  document: DiagramDocument,
  graph: LayoutGraph,
  quality: QualityReport,
): GeneralityEvaluation {
  const conceptMatches = new Map(fixture.requiredConcepts.map((concept) => [
    concept,
    findConceptIds(document, concept, fixture.conceptAliases?.[concept], fixture.conceptMatchMode),
  ]));
  const missingConcepts = fixture.requiredConcepts.filter((concept) => !conceptMatches.get(concept)?.length);
  const missingRelations = fixture.requiredRelations.filter(([source, target]) =>
    !hasRequiredRelation(document, conceptMatches.get(source) || [], conceptMatches.get(target) || [], fixture.relationMaxHops ?? 4));
  const isolatedNodeRate = ratio(countIsolatedNodes(document), document.semantic.nodes.length);
  const placeholderCount = evaluateSemanticQuality(document.semantic)
    .filter((diagnostic) => diagnostic.code === "semantic-placeholder-label")
    .flatMap((diagnostic) => diagnostic.elementIds || []).length;
  const primaryIds = document.semantic.nodes.filter((node) => node.importance === "primary").map((node) => node.id);
  const backboneCoverage = primaryIds.length
    ? ratio(primaryIds.filter((id) => graph.primaryBackbone.includes(id)).length, primaryIds.length)
    : ratio(graph.primaryBackbone.length, connectedNodeCount(document));
  const geometryHardErrors = quality.metrics.nodeOverlapCount
    + quality.metrics.edgeThroughNodeCount
    + quality.metrics.invalidEndpointCount
    + quality.metrics.textOverflowCount
    + quality.metrics.containerOverflowCount;
  const conceptRecall = 1 - ratio(missingConcepts.length, fixture.requiredConcepts.length);
  const relationRecall = 1 - ratio(missingRelations.length, fixture.requiredRelations.length);
  return {
    fixtureId: fixture.id,
    conceptRecall,
    relationRecall,
    isolatedNodeRate,
    placeholderLabelRate: ratio(placeholderCount, document.semantic.nodes.length),
    primaryBackboneCoverage: backboneCoverage,
    geometryHardErrors,
    passed: conceptRecall === 1
      && relationRecall === 1
      && isolatedNodeRate === 0
      && placeholderCount === 0
      && backboneCoverage >= 0.8
      && geometryHardErrors === 0,
    missingConcepts,
    missingRelations,
  };
}

export function summarizeGeneralityResults(results: GeneralityEvaluation[]): GeneralityBenchmarkSummary {
  return {
    caseCount: results.length,
    passRate: average(results.map((result) => Number(result.passed))),
    averageConceptRecall: average(results.map((result) => result.conceptRecall)),
    averageRelationRecall: average(results.map((result) => result.relationRecall)),
    averagePrimaryBackboneCoverage: average(results.map((result) => result.primaryBackboneCoverage)),
    averageIsolatedNodeRate: average(results.map((result) => result.isolatedNodeRate)),
    totalGeometryHardErrors: results.reduce((total, result) => total + result.geometryHardErrors, 0),
  };
}

export function findConceptIds(document: DiagramDocument, concept: string, aliases: string[] = [], mode?: "labels"): string[] {
  const expected = [concept, ...aliases].map(normalizeText).filter(Boolean);
  return [...document.semantic.nodes, ...document.semantic.containers]
    .filter((element) => {
      if (mode === "labels") return [concept, ...aliases].some((candidate) => matchesLabel(element.label, candidate));
      const actual = normalizeText(`${element.label} ${"description" in element ? element.description || "" : ""}`);
      return expected.some((candidate) => actual.includes(candidate));
    })
    .map((element) => element.id);
}

function hasRequiredRelation(document: DiagramDocument, sourceIds: string[], targetIds: string[], maxHops: number): boolean {
  const targets = new Set(targetIds);
  if (!sourceIds.length || !targets.size) return false;
  const outgoing = new Map<string, string[]>();
  for (const edge of document.semantic.edges) {
    outgoing.set(edge.sourceId, [...(outgoing.get(edge.sourceId) || []), edge.targetId]);
    if (!edge.directed) outgoing.set(edge.targetId, [...(outgoing.get(edge.targetId) || []), edge.sourceId]);
  }
  return sourceIds.some((sourceId) => reachesAnyTarget(sourceId, targets, outgoing, maxHops));
}

export function matchesLabel(label: string, candidate: string): boolean {
  if (!/^[a-z\d\s-]+$/i.test(candidate)) return normalizeText(label).includes(normalizeText(candidate));
  const words = (value: string) => value.toLowerCase().replace(/[^a-z\d]+/g, " ").trim();
  return (` ${words(label)} `).includes(` ${words(candidate)} `);
}

function reachesAnyTarget(
  sourceId: string,
  targets: Set<string>,
  outgoing: Map<string, string[]>,
  maxDepth: number,
): boolean {
  let frontier = [sourceId];
  const visited = new Set(frontier);
  for (let depth = 0; depth < maxDepth; depth += 1) {
    const next: string[] = [];
    for (const current of frontier) {
      for (const target of outgoing.get(current) || []) {
        if (targets.has(target)) return true;
        if (!visited.has(target)) next.push(target);
        visited.add(target);
      }
    }
    frontier = next;
    if (!frontier.length) break;
  }
  return false;
}

function countIsolatedNodes(document: DiagramDocument): number {
  const connected = new Set(document.semantic.edges.flatMap((edge) => [edge.sourceId, edge.targetId]));
  return document.semantic.nodes.filter((node) => !connected.has(node.id)).length;
}

function connectedNodeCount(document: DiagramDocument): number {
  const connected = new Set(document.semantic.edges.flatMap((edge) => [edge.sourceId, edge.targetId]));
  return document.semantic.nodes.filter((node) => connected.has(node.id)).length;
}

function normalizeText(value: string): string {
  return value.toLocaleLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}

function ratio(value: number, total: number): number {
  return total > 0 ? value / total : value === 0 ? 0 : 1;
}

function average(values: number[]): number {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0;
}
