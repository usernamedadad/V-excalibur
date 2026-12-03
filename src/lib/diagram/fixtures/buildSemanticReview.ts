import type { DiagramDocument } from "../ir/types";
import type { evaluateSemanticCompleteness } from "./evaluateSemanticCompleteness";

type FrozenReport = ReturnType<typeof evaluateSemanticCompleteness>;

/** Evidence for human review only. This must never change the frozen v3 gate. */
export function buildSemanticReview(document: DiagramDocument, frozen: FrozenReport) {
  const elements = [...document.semantic.nodes, ...document.semantic.containers];
  const byId = new Map(elements.map((element) => [element.id, element]));
  const matched = new Map(frozen.concepts.map((item) => [item.concept, item.matchedElementIds]));
  const edges = document.semantic.edges.map((edge) => ({
    id: edge.id, sourceId: edge.sourceId, sourceLabel: byId.get(edge.sourceId)?.label ?? null,
    targetId: edge.targetId, targetLabel: byId.get(edge.targetId)?.label ?? null,
    directed: edge.directed, kind: edge.kind, label: edge.label ?? null,
  }));
  const concepts = frozen.concepts.map(({ concept, matchedElementIds }) => {
    const neighborIds = new Set<string>();
    if (!matchedElementIds.length) {
      for (const relation of frozen.relationEvidence) {
        if (relation.target === concept) {
          for (const edge of edges) if (matched.get(relation.source)?.includes(edge.sourceId)) neighborIds.add(edge.targetId);
        }
        if (relation.source === concept) {
          for (const edge of edges) if (matched.get(relation.target)?.includes(edge.targetId)) neighborIds.add(edge.sourceId);
        }
      }
    }
    return {
      concept, frozenMatchedElementIds: matchedElementIds,
      status: matchedElementIds.length ? "matched-frozen" as const : "needs-human-review" as const,
      // Graph adjacency is a search hint, not proof of semantic equivalence.
      adjacentCandidates: [...neighborIds].filter((id) => byId.has(id)).map((id) => ({
        id, label: byId.get(id)!.label, kind: byId.get(id)!.kind,
        incomingEdgeIds: edges.filter((edge) => edge.targetId === id).map((edge) => edge.id),
        outgoingEdgeIds: edges.filter((edge) => edge.sourceId === id).map((edge) => edge.id),
      })),
    };
  });
  return {
    version: "semantic-human-review-v1", fixtureId: frozen.fixtureId,
    frozenVersion: frozen.version, frozenAutomatedGatePassed: frozen.automatedGatePassed,
    acceptance: "evidence-only-not-an-acceptance-gate" as const,
    concepts,
    relations: frozen.relationEvidence.map((relation) => ({
      source: relation.source, target: relation.target, frozenStatus: relation.status,
      frozenSourceIds: relation.sourceIds, frozenTargetIds: relation.targetIds,
      frozenMatchedEdgeIds: relation.matchedEdgeIds,
      // Preserve nearby evidence even if an endpoint did not match the frozen label.
      incidentEdges: edges.filter((edge) => relation.sourceIds.includes(edge.sourceId)
        || relation.targetIds.includes(edge.targetId)),
    })),
    inventory: { elements: elements.map((element) => ({ id: element.id, label: element.label, kind: element.kind })), edges },
  };
}

export interface ManualConceptDecision {
  concept: string;
  verdict: "equivalent-visible" | "genuinely-missing" | "uncertain";
  elementIds: string[];
  reason: string;
}

/** Attach explicit, inspectable human findings; never recalculate acceptance. */
export function adjudicateSemanticReview(
  review: ReturnType<typeof buildSemanticReview>, decisions: ManualConceptDecision[],
) {
  const unresolved = new Set(review.concepts.filter((item) => item.status === "needs-human-review")
    .map((item) => item.concept));
  const knownIds = new Set(review.inventory.elements.map((item) => item.id));
  const seen = new Set<string>();
  for (const decision of decisions) {
    if (!unresolved.has(decision.concept) || seen.has(decision.concept)) throw new Error(`Invalid review concept: ${decision.concept}`);
    if (!decision.reason.trim()) throw new Error(`Review reason required: ${decision.concept}`);
    if (decision.elementIds.some((id) => !knownIds.has(id))) throw new Error(`Unknown review element: ${decision.concept}`);
    if (decision.verdict === "equivalent-visible" && !decision.elementIds.length) {
      throw new Error(`Visible evidence required: ${decision.concept}`);
    }
    if (decision.verdict !== "equivalent-visible" && decision.elementIds.length) {
      throw new Error(`Only equivalence may cite matching elements: ${decision.concept}`);
    }
    seen.add(decision.concept);
  }
  return {
    ...review,
    humanFindings: decisions,
    awaitingReview: [...unresolved].filter((concept) => !seen.has(concept)),
    // A human finding is diagnostic; it cannot silently turn a frozen failure into success.
    frozenAutomatedGatePassed: review.frozenAutomatedGatePassed,
  };
}
