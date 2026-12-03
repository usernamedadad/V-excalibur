import type { DiagramDocument, DiagramSemanticModel } from "../ir/types";
import type { QualityReport } from "../quality/types";
import { evaluateFlowReachability } from "../planning/flowReachability";
import { evaluateSemanticQuality } from "../planning/semanticQuality";
import { evaluateModuleStructure } from "../planning/moduleStructure";
import { findConceptIds } from "./evaluateGenerality";
import { evaluateRoleRelations, type RoleRelationContract } from "./evaluateRoleRelations";
import type { GenerationFixture } from "./types";

export const SEMANTIC_COMPLETENESS_VERSION = "semantic-completeness-v3";
const APPLICABLE_KINDS = ["flowchart", "architecture", "data-flow", "data-pipeline"];

export function evaluateSemanticCompleteness(
  fixture: GenerationFixture, document: DiagramDocument, quality: QualityReport,
  roleContracts: RoleRelationContract[] = [],
) {
  const applicable = APPLICABLE_KINDS.includes(document.kind);
  const concepts = new Map(fixture.requiredConcepts.map((concept) => [concept,
    findConceptIds(document, concept, fixture.conceptAliases?.[concept], fixture.conceptMatchMode)]));
  const roleAudit = evaluateRoleRelations(fixture, document, roleContracts);
  const relationEvidence = fixture.requiredRelations.map(([source, target]) => {
    const matching = roleAudit.relations.filter((item) => item.contract.source === source && item.contract.target === target);
    const sourceIds = conceptIds(fixture, document, source);
    const targetIds = conceptIds(fixture, document, target);
    const genericPath = matching.length ? undefined : findDirectedPath(document.semantic, sourceIds, targetIds, fixture.relationMaxHops ?? 4);
    return { source, target, sourceIds, targetIds, matchedRoleContracts: matching.map((item) => item.contract),
      matchedEdgeIds: matching.flatMap((item) => item.matchedEdgeIds),
      membershipEvidence: matching.flatMap((item) => item.membershipEvidence),
      status: matching.length
        ? matching.every((item) => isVerified(item.status)) ? "verified-role-contract" : "unverified-role-contract"
        : genericPath ? "verified-directed-path" : !sourceIds.length || !targetIds.length ? "unresolved-endpoints" : "no-directed-path" };
  });
  const structure = evaluateModuleStructure(document.semantic);
  const flow = document.kind === "flowchart" ? evaluateFlowReachability(document.semantic) : undefined;
  const semanticDiagnostics = evaluateSemanticQuality(document.semantic);
  const hardGeometryErrors = quality.metrics.nodeOverlapCount + quality.metrics.edgeThroughNodeCount
    + quality.metrics.invalidEndpointCount + quality.metrics.textOverflowCount + quality.metrics.containerOverflowCount;
  const checks = [
    check("nonempty-diagram", document.semantic.nodes.length > 0),
    check("required-concepts", fixture.requiredConcepts.every((concept) => concepts.get(concept)?.length)),
    check("required-relations-v3", relationEvidence.every((item) => item.status.startsWith("verified"))),
    check("role-contracts-v3", roleAudit.relations.every((item) => isVerified(item.status))),
    check("relation-diagnostics-v3", roleAudit.diagnostics.length === 0),
    check("semantic-components-v3", structure.componentCount <= 1),
    check("module-interfaces-v3", structure.detachedModuleIds.length === 0),
    check("no-placeholder-labels", !semanticDiagnostics.some((item) => item.code === "semantic-placeholder-label")),
    check("geometry-hard-errors", hardGeometryErrors === 0),
    check("label-collisions", quality.metrics.labelCollisionCount === 0),
    check("grouping-violations", quality.metrics.groupingViolationCount === 0),
  ];
  if (flow) {
    checks.push(check("flow-entry-reachability-v3", flow.unreachable.length === 0));
    checks.push(check("flow-exit-reachability-v3", flow.trapped.length === 0));
  }
  return {
    version: SEMANTIC_COMPLETENESS_VERSION, fixtureId: fixture.id, applicable,
    checks, concepts: [...concepts].map(([concept, ids]) => ({ concept, matchedElementIds: ids })),
    relationEvidence, roleAudit, structure, flow,
    automatedGatePassed: applicable ? checks.every((item) => item.passed) : null,
    acceptance: "automated-structural-gate-not-full-acceptance" as const,
    manualReviewRequired: ["domain-correctness", "visual-quality", "native-editing-roundtrip"],
  };
}


function findDirectedPath(model: DiagramSemanticModel, sources: string[], targets: string[], maxHops: number) {
  if (!sources.length || !targets.length || maxHops < 1) return undefined;
  const known = new Set([...model.nodes, ...model.containers].map((item) => item.id));
  const targetSet = new Set(targets.filter((id) => known.has(id)));
  const outgoing = new Map<string, { id: string; target: string }[]>();
  for (const edge of model.edges) {
    if (!edge.directed || !known.has(edge.sourceId) || !known.has(edge.targetId)) continue;
    outgoing.set(edge.sourceId, [...(outgoing.get(edge.sourceId) || []), { id: edge.id, target: edge.targetId }]);
  }
  const queue = sources.filter((id) => known.has(id)).map((id) => ({ id, edges: [] as string[] }));
  const visited = new Set(queue.map((item) => item.id));
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const current = queue[cursor];
    if (current.edges.length >= maxHops) continue;
    for (const next of outgoing.get(current.id) || []) {
      const edges = [...current.edges, next.id];
      if (targetSet.has(next.target)) return edges;
      if (!visited.has(next.target)) { visited.add(next.target); queue.push({ id: next.target, edges }); }
    }
  }
  return undefined;
}

function conceptIds(fixture: GenerationFixture, document: DiagramDocument, concept: string) {
  return findConceptIds(document, concept, fixture.conceptAliases?.[concept], fixture.conceptMatchMode);
}
function isVerified(status: string) { return status === "verified-path" || status === "verified-membership"; }
function check(code: string, passed: boolean) { return { code, passed, elementIds: [] as string[] }; }
