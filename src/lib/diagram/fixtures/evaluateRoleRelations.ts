import type { DiagramDocument } from "../ir/types";
import { findRolePath, type RelationPathContract } from "../planning/relationPaths";
import { resolveRelationRole, validateRelationRoles } from "../planning/relationRoles";
import { findConceptIds } from "./evaluateGenerality";
import type { GenerationFixture } from "./types";
import { deploymentMembership, edgeRoleEvidence, validateCompositeRelations } from "../planning/relationEvidence";

export interface RoleRelationContract extends RelationPathContract { source: string; target: string }
// v1.1 fixed canonical kinds; v1.2 binds endpoint concepts to visible labels, not descriptions.
export const ROLE_AUDIT_VERSION = "relation-roles-v1.3";

// Supplemental checks derived from existing fixture relations; v1/v2 criteria stay unchanged.
export const roleRelationCriteria: Record<string, RoleRelationContract[]> = {
  "architecture-archive": [
    { source: "Portal", target: "Catalog service", roles: ["call"], maxHops: 1 },
    { source: "Catalog service", target: "Image archive", roles: ["call"], maxHops: 1 },
    { source: "Image archive", target: "Catalog service", roles: ["data", "return"], maxHops: 1 },
    { source: "Catalog service", target: "Portal", roles: ["return"], maxHops: 1 },
    { source: "Catalog service", target: "Compute host", roles: ["deployment"], maxHops: 1 },
  ],
  "rag-complete": [{ source: "向量数据库", target: "检索", roles: ["data", "return"], maxHops: 1 }],
  "saas-complex": [{ source: "客户端", target: "API 网关", roles: ["call", "data"], maxHops: 4 }],
  "medical-triage": [{ source: "处置", target: "住院", roles: ["control"], maxHops: 4 }],
};

export function evaluateRoleRelations(fixture: GenerationFixture, document: DiagramDocument, contracts: RoleRelationContract[] = []) {
  const relations = contracts.map((contract) => {
    const sources = findConceptIds(document, contract.source, fixture.conceptAliases?.[contract.source], "labels");
    const targets = findConceptIds(document, contract.target, fixture.conceptAliases?.[contract.target], "labels");
    const path = findRolePath(document.semantic, document.kind, sources, targets, contract);
    const membership = contract.roles.includes("deployment") && contract.maxHops >= 1
      ? deploymentMembership(document.semantic, sources, targets) : [];
    return { contract, sourceIds: sources, targetIds: targets, matchedEdgeIds: path || [],
      membershipEvidence: membership,
      status: path ? "verified-path" : membership.length ? "verified-membership"
        : !sources.length || !targets.length ? "unresolved-endpoints" : "no-verified-role-path" };
  });
  const applicable = ["flowchart", "architecture", "data-flow", "data-pipeline"].includes(document.kind);
  const diagnostics = [...validateRelationRoles(document.semantic, document.kind),
    ...validateCompositeRelations(document.semantic, document.kind)];
  return { version: ROLE_AUDIT_VERSION, conceptMatchMode: "labels", edges: document.semantic.edges.map((edge) => resolveRelationRole(edge, document.kind)),
    compositeEvidence: document.semantic.edges.map((edge) => edgeRoleEvidence(document.semantic, document.kind, edge)),
    applicable, diagnostics, relations,
    automatedGatePassed: applicable ? !diagnostics.length && relations.every((relation) => ["verified-path", "verified-membership"].includes(relation.status)) : null,
    acceptance: "supplemental-not-full-acceptance" };
}
