import { describe, expect, it } from "vitest";
import type { DiagramSemanticModel } from "../ir/types";
import { deploymentMembership, edgeRoleEvidence, validateCompositeRelations, validateReadResults } from "./relationEvidence";
import { findRolePath } from "./relationPaths";

function model(): DiagramSemanticModel {
  return { nodes: [{ id: "a", kind: "client", label: "A" }, { id: "b", kind: "service", label: "B", parentId: "h" }],
    containers: [{ id: "h", kind: "host", label: "H" }], edges: [
      { id: "q", sourceId: "a", targetId: "b", kind: "call", directed: true },
      { id: "r", sourceId: "b", targetId: "a", kind: "data", directed: true, data: { responseTo: "q" } },
    ] };
}

describe("composite relation evidence", () => {
  it("flags a store read without a corresponding result but not a write or service call", () => {
    const value = model();
    value.nodes[1].kind = "datastore";
    value.edges = [{ id: "read", sourceId: "a", targetId: "b", kind: "call", label: "查询目录", directed: true }];
    expect(validateReadResults(value, "architecture")).toContainEqual(expect.objectContaining({
      code: "semantic-read-result-unverified", elementIds: ["read"],
    }));
    value.edges[0].label = "写入目录";
    expect(validateReadResults(value, "architecture")).toEqual([]);
    value.edges[0].label = "查询目录";
    value.nodes[1].kind = "service";
    expect(validateReadResults(value, "architecture")).toEqual([]);
    expect(validateReadResults(value, "er")).toEqual([]);
  });

  it("requires a correlated return and never accepts an arbitrary reverse data edge", () => {
    const value = model();
    value.nodes[1].kind = "database";
    value.edges[0].label = "search records";
    value.edges[1].data = undefined;
    expect(validateReadResults(value, "architecture")).toHaveLength(1);
    value.edges[1].data = { responseTo: "q" };
    expect(validateReadResults(value, "architecture")).toEqual([]);
  });
  it("verifies an explicitly correlated data response without changing the document", () => {
    const value = model();
    const before = structuredClone(value);
    expect(edgeRoleEvidence(value, "architecture", value.edges[1]).roles).toEqual(["data", "return"]);
    expect(findRolePath(value, "architecture", ["b"], ["a"], { roles: ["return"], maxHops: 1 })).toEqual(["r"]);
    expect(value).toEqual(before);
  });
  it.each([undefined, "missing", "r", 42])("does not infer a response from unverified correlation %s", (responseTo) => {
    const value = model();
    value.edges[1].data = { responseTo };
    expect(findRolePath(value, "architecture", ["b"], ["a"], { roles: ["return"], maxHops: 1 })).toBeUndefined();
  });
  it.each(["same-direction", "undirected", "not-call", "duplicate-id"])("rejects %s request evidence", (mode) => {
    const value = model();
    if (mode === "same-direction") value.edges[0].sourceId = "b";
    if (mode === "undirected") value.edges[0].directed = false;
    if (mode === "not-call") value.edges[0].kind = "dependency";
    if (mode === "duplicate-id") value.edges.push({ ...value.edges[0] });
    expect(validateCompositeRelations(value, "architecture")).not.toEqual([]);
  });
  it("adds data only for an explicit payload and rejects malformed payloads", () => {
    const value = model();
    value.edges[1].kind = "return";
    value.edges[1].data = { carriesData: true };
    expect(edgeRoleEvidence(value, "architecture", value.edges[1]).roles).toEqual(["return", "data"]);
    value.edges[1].data = { carriesData: "true" };
    expect(edgeRoleEvidence(value, "architecture", value.edges[1]).roles).toEqual([]);
    value.edges[1].data = { carriesData: true };
    value.edges[1].kind = "deployment";
    expect(validateCompositeRelations(value, "architecture")).not.toEqual([]);
  });
  it("accepts direct host membership but not generic, reverse or transitive containment", () => {
    const value = model();
    expect(deploymentMembership(value, ["b"], ["h"])).toEqual([{ nodeId: "b", hostId: "h", source: "parentId" }]);
    expect(deploymentMembership(value, ["h"], ["b"])).toEqual([]);
    value.containers[0].kind = "module";
    expect(deploymentMembership(value, ["b"], ["h"])).toEqual([]);
    value.containers.push({ id: "outer", kind: "host", label: "Outer" });
    value.containers[0].parentId = "outer";
    expect(deploymentMembership(value, ["b"], ["outer"])).toEqual([]);
  });
});
