import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { evaluateRoleRelations, type RoleRelationContract } from "./evaluateRoleRelations";
import type { GenerationFixture } from "./types";

const fixture: GenerationFixture = { id: "neutral-roles", kind: "architecture", locale: "en", prompt: "Show returned data",
  requiredConcepts: ["Store", "Reader"], requiredRelations: [["Store", "Reader"]], conceptMatchMode: "labels" };
const contracts: RoleRelationContract[] = [{ source: "Store", target: "Reader", roles: ["data", "return"], maxHops: 1 }];
function document() {
  const value = createDiagramDocument({ kind: "architecture" });
  value.semantic.nodes = ["Store", "Reader"].map((id) => ({ id, label: id, kind: "service" }));
  value.semantic.edges = [{ id: "request", sourceId: "Reader", targetId: "Store", kind: "call", directed: true }];
  return value;
}

describe("supplemental versioned role reports", () => {
  it("records host membership separately from physical edges", () => {
    const value = document();
    value.semantic.containers = [{ id: "h", label: "Host", kind: "host" }];
    value.semantic.nodes[0].parentId = "h";
    const contract: RoleRelationContract = { source: "Store", target: "Host", roles: ["deployment"], maxHops: 1 };
    const report = evaluateRoleRelations(fixture, value, [contract]);
    expect(report.relations[0]).toMatchObject({ status: "verified-membership", matchedEdgeIds: [],
      membershipEvidence: [{ nodeId: "Store", hostId: "h", source: "parentId" }] });
    expect(report.automatedGatePassed).toBe(true);
    expect(evaluateRoleRelations(fixture, value, [{ ...contract, roles: ["data"] }]).automatedGatePassed).toBe(false);
  });

  it("blocks invalid composite metadata even without a required relation", () => {
    const value = document();
    value.semantic.edges[0].data = { responseTo: "missing" };
    expect(evaluateRoleRelations(fixture, value).automatedGatePassed).toBe(false);
  });
  it("distinguishes an absent return path from missing endpoint concepts", () => {
    const value = document();
    const report = evaluateRoleRelations(fixture, value, contracts);
    expect(report.relations[0]).toMatchObject({ sourceIds: ["Store"], targetIds: ["Reader"], status: "no-verified-role-path" });
    expect(report.automatedGatePassed).toBe(false);
    value.semantic.nodes[0].label = "Something else";
    expect(evaluateRoleRelations(fixture, value, contracts).relations[0].status).toBe("unresolved-endpoints");
  });

  it("retains matched edge evidence without granting full acceptance", () => {
    const value = document();
    value.semantic.edges.push({ id: "response", sourceId: "Store", targetId: "Reader", kind: "return", directed: true });
    const report = evaluateRoleRelations(fixture, value, contracts);
    expect(report.relations[0].matchedEdgeIds).toEqual(["response"]);
    expect(report.automatedGatePassed).toBe(true);
    expect(report.acceptance).toBe("supplemental-not-full-acceptance");
  });

  it("does not borrow a description's mention of another object as an endpoint", () => {
    const value = document();
    value.semantic.nodes[0].label = "Decision";
    value.semantic.nodes[0].description = "May route to Store";
    value.semantic.edges = [{ id: "data", sourceId: "Store", targetId: "Reader", kind: "data", directed: true }];
    const report = evaluateRoleRelations({ ...fixture, conceptMatchMode: undefined }, value, contracts);
    expect(report.relations[0]).toMatchObject({ sourceIds: [], status: "unresolved-endpoints" });
  });

  it("does not claim this role contract has checked class or ER grammar", () => {
    const value = createDiagramDocument({ kind: "class" });
    expect(evaluateRoleRelations({ ...fixture, kind: "class" }, value)).toMatchObject({ applicable: false, automatedGatePassed: null });
  });
});
