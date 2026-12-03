import type { DiagramDocument, SemanticEdge } from "../ir/types";
import type { LayoutGraph } from "../layout/types";
import type { QualityReport } from "../quality/types";
import { evaluateGeneralityResult, findConceptIds, matchesLabel } from "./evaluateGenerality";
import { checkStructure, members, type QualityCheck } from "./typedStructureChecks";
import { backbonePolicy, TYPED_QUALITY_VERSION, type RelationContract, type TypedQualityCriteria } from "./typedQualityCriteria";
import type { GenerationFixture } from "./types";

/** Supplement v1, never overwrite it. Passing these gates is NOT whole-batch acceptance. */
export function evaluateTypedQuality(
  fixture: GenerationFixture, document: DiagramDocument, graph: LayoutGraph,
  quality: QualityReport, criteria: TypedQualityCriteria = {},
) {
  const legacy = evaluateGeneralityResult(fixture, document, graph, quality);
  const policy = backbonePolicy(fixture.kind);
  const checks: QualityCheck[] = [
    ...checkStructure(document, criteria),
    check("diagram-kind", document.kind === fixture.kind && document.intent.kind === fixture.kind),
    check("node-budget", fixture.maxNodes === undefined || document.semantic.nodes.length <= fixture.maxNodes),
    check("required-concepts", legacy.missingConcepts.length === 0),
    check("required-relations", legacy.missingRelations.length === 0),
    check("no-isolated-nodes", legacy.isolatedNodeRate === 0),
    check("no-placeholder-labels", legacy.placeholderLabelRate === 0),
    check("geometry-hard-errors", legacy.geometryHardErrors === 0),
    check("label-collisions", quality.metrics.labelCollisionCount === 0),
    check("grouping-violations", quality.metrics.groupingViolationCount === 0),
  ];
  if (policy === "legacy-minimum-0.8") checks.push(check("legacy-backbone-coverage", legacy.primaryBackboneCoverage >= 0.8));
  const relationEvidence = (criteria.relations || []).map((contract) => {
    const sourceIds = findIds(fixture, document, contract.source);
    const targetIds = findIds(fixture, document, contract.target);
    const candidates = document.semantic.edges.filter((edge) => connects(edge, sourceIds, targetIds, contract.directed));
    const matches = candidates.filter((edge) => matchesContract(edge, contract, sourceIds));
    return { contract, candidateEdgeIds: candidates.map((edge) => edge.id), matchedEdgeIds: matches.map((edge) => edge.id) };
  });
  checks.push(...relationEvidence.map((evidence) => ({ code: `relation-contract:${evidence.contract.source}->${evidence.contract.target}`,
    passed: evidence.matchedEdgeIds.length > 0, elementIds: evidence.candidateEdgeIds })));
  for (const concept of criteria.requiredSelfCalls || []) {
    const ids = findIds(fixture, document, concept);
    checks.push(check(`self-call:${concept}`, document.semantic.edges.some((edge) => ids.includes(edge.sourceId)
      && edge.sourceId === edge.targetId && edge.kind === "call" && edge.directed)));
  }
  for (const requirement of criteria.requiredMessages || []) {
    const sources = findIds(fixture, document, requirement.source);
    const ids = document.semantic.edges.filter((edge) => sources.includes(edge.sourceId)
      && requirement.labels.some((label) => matchesLabel(edge.label || "", label))).map((edge) => edge.id);
    checks.push({ code: `required-message:${requirement.concept}`, passed: ids.length > 0, elementIds: ids });
  }
  for (const concept of criteria.requiredForeignKeyConcepts || []) {
    const ids = findIds(fixture, document, concept);
    checks.push(check(`foreign-key:${concept}`, document.semantic.nodes.some((node) => ids.includes(node.id)
      && members(node, "fields").some((field) => field.foreignKey === true))));
  }
  for (const concept of criteria.requiredGroups || []) {
    const ids = findIds(fixture, document, concept);
    const groups = document.semantic.containers.filter((container) => ids.includes(container.id));
    checks.push(check(`populated-group:${concept}`, groups.some((group) =>
      document.semantic.nodes.some((node) => isDescendant(document, node.parentId, group.id)))));
  }
  const conceptEvidence = fixture.requiredConcepts.map((concept) => {
    const ids = findIds(fixture, document, concept);
    return { concept, matchedElementIds: ids,
      labelMatchedElementIds: findConceptIds(document, concept, fixture.conceptAliases?.[concept], "labels"),
      status: ids.length ? "matched-by-frozen-criteria" : "unresolved-needs-review" };
  });
  return {
    version: TYPED_QUALITY_VERSION, fixtureId: fixture.id, backbonePolicy: policy,
    legacy: { version: "generality-v1", ...legacy },
    checks, conceptEvidence, relationEvidence,
    automatedGatePassed: checks.every((item) => item.passed),
    acceptance: "not-assessed" as const,
    manualReviewRequired: ["domain-correctness-and-prompt-coverage", "visual-and-native-editing-review"],
    unresolvedConcepts: legacy.missingConcepts, unresolvedRelations: legacy.missingRelations,
    metrics: quality.metrics,
  };
}

function check(code: string, passed: boolean): QualityCheck { return { code, passed, elementIds: [] }; }
function findIds(fixture: GenerationFixture, document: DiagramDocument, concept: string): string[] {
  return findConceptIds(document, concept, fixture.conceptAliases?.[concept], fixture.conceptMatchMode);
}

function connects(edge: SemanticEdge, sources: string[], targets: string[], directed: boolean): boolean {
  return (sources.includes(edge.sourceId) && targets.includes(edge.targetId))
    || (!directed && sources.includes(edge.targetId) && targets.includes(edge.sourceId));
}

function matchesContract(edge: SemanticEdge, contract: RelationContract, sources: string[]): boolean {
  if (!contract.kinds.includes(edge.kind) || edge.directed !== contract.directed) return false;
  const reversed = !sources.includes(edge.sourceId);
  const sourceCardinality = edge.data?.[reversed ? "targetCardinality" : "sourceCardinality"];
  const targetCardinality = edge.data?.[reversed ? "sourceCardinality" : "targetCardinality"];
  return (!contract.sourceCardinality || contract.sourceCardinality.includes(String(sourceCardinality)))
    && (!contract.targetCardinality || contract.targetCardinality.includes(String(targetCardinality)));
}

function isDescendant(document: DiagramDocument, parent: string | undefined, groupId: string): boolean {
  const visited = new Set<string>();
  while (parent && !visited.has(parent)) {
    if (parent === groupId) return true;
    visited.add(parent);
    parent = document.semantic.containers.find((container) => container.id === parent)?.parentId;
  }
  return false;
}
