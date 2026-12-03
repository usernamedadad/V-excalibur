import { describe, expect, it } from "vitest";
import type { DiagramSemanticModel, SemanticEdge } from "../ir/types";
import { resolveRelationRole, validateRelationRoles } from "./relationRoles";
import { findRolePath } from "./relationPaths";
import { flowchartPlugin } from "../plugins/flowchart";

function edge(id: string, sourceId: string, targetId: string, kind: string): SemanticEdge {
  return { id, sourceId, targetId, kind, directed: true };
}
function model(edges: SemanticEdge[]): DiagramSemanticModel {
  return { nodes: ["a", "b", "c"].map((id) => ({ id, label: id, kind: "process" })), edges, containers: [] };
}

describe("domain-neutral relation roles", () => {
  it.each([
    ["control", "control"], ["data", "data"],
    ["request", "call"], ["response", "return"], ["data_flow", "data"],
    ["deployment", "deployment"], ["dependency", "dependency"], ["sequence-flow", "control"],
  ])("recognizes %s without changing the source edge", (kind, role) => {
    const input = edge("ab", "a", "b", kind);
    const original = structuredClone(input);
    expect(resolveRelationRole(input, "architecture")).toMatchObject({ role, source: "kind", conflict: false });
    expect(input).toEqual(original);
  });

  it("leaves data access and generic architectural flow ambiguous", () => {
    for (const kind of ["data_access", "routing", "flow", "subscribe", "constructor"]) {
      const input = { ...edge("ab", "a", "b", kind), label: "返回数据" };
      expect(resolveRelationRole(input, "architecture").role).toBe("unknown");
    }
    expect(resolveRelationRole(edge("ab", "a", "b", "flow"), "flowchart").role).toBe("control");
  });

  it("accepts explicit metadata but rejects a conflict with a known kind", () => {
    expect(resolveRelationRole({ ...edge("ab", "a", "b", "routing"), data: { relationRole: "call" } }, "architecture"))
      .toMatchObject({ role: "call", source: "metadata" });
    const conflict = { ...edge("ab", "a", "b", "deployment"), data: { relationRole: "data" } };
    expect(resolveRelationRole(conflict, "architecture")).toMatchObject({ role: "unknown", conflict: true });
    expect(validateRelationRoles(model([conflict]), "architecture")[0].code).toBe("semantic-conflicting-relation-role");
  });

  it.each([null, "invented", 1, {}, []])("does not coerce invalid role metadata %j", (relationRole) => {
    const input = { ...edge("ab", "a", "b", "call"), data: { relationRole } };
    expect(resolveRelationRole(input, "architecture")).toMatchObject({ role: "unknown", invalidMetadata: true });
  });

  it("does not alter professional grammars that do not use this contract", () => {
    expect(validateRelationRoles(model([edge("ab", "a", "b", "association")]), "class")).toEqual([]);
    expect(validateRelationRoles(model([edge("ab", "a", "b", "one-to-many")]), "er")).toEqual([]);
  });

  it("warns on directional roles without a direction", () => {
    expect(validateRelationRoles(model([{ ...edge("ab", "a", "b", "data-flow"), directed: false }]), "architecture")[0].code)
      .toBe("semantic-relation-direction-unverified");
  });
});

describe("role-constrained paths", () => {
  const contract = { roles: ["data" as const], maxHops: 3 };
  it.each(["deployment", "dependency", "call", "return", "flow"])("does not substitute %s for a data hop", (kind) => {
    const input = model([edge("ab", "a", "b", "data-flow"), edge("bc", "b", "c", kind)]);
    expect(findRolePath(input, "architecture", ["a"], ["c"], contract)).toBeUndefined();
  });

  it("retains the path evidence and honors each contract's budget", () => {
    const input = model([edge("ab", "a", "b", "data-flow"), edge("bc", "b", "c", "data-flow")]);
    expect(findRolePath(input, "architecture", ["a"], ["c"], contract)).toEqual(["ab", "bc"]);
    expect(findRolePath(input, "architecture", ["a"], ["c"], { ...contract, maxHops: 1 })).toBeUndefined();
  });

  it("does not reverse requests to manufacture returned data", () => {
    const input = model([edge("request", "a", "b", "call")]);
    expect(findRolePath(input, "architecture", ["b"], ["a"], { roles: ["return", "data"], maxHops: 1 })).toBeUndefined();
    input.edges.push(edge("result", "b", "a", "return"));
    expect(findRolePath(input, "architecture", ["b"], ["a"], { roles: ["return", "data"], maxHops: 1 })).toEqual(["result"]);
  });

  it("does not invent direction for an undirected edge unless the contract explicitly allows it", () => {
    const input = model([{ ...edge("ab", "a", "b", "data-flow"), directed: false }]);
    expect(findRolePath(input, "architecture", ["a"], ["b"], contract)).toBeUndefined();
    expect(findRolePath(input, "architecture", ["b"], ["a"], { ...contract, allowUndirected: true })).toEqual(["ab"]);
  });

  it("terminates on cycles, rejects invalid endpoints and never counts zero hops", () => {
    const input = model([edge("ab", "a", "b", "data-flow"), edge("ba", "b", "a", "data-flow")]);
    expect(findRolePath(input, "architecture", ["a"], ["c"], contract)).toBeUndefined();
    expect(findRolePath(model([]), "architecture", ["a"], ["a"], contract)).toBeUndefined();
    const invalid = model([edge("missing", "a", "missing", "data-flow")]);
    expect(findRolePath(invalid, "architecture", ["a"], ["missing"], contract)).toBeUndefined();
  });
});

describe("flowchart branch evidence", () => {
  it("does not count deployment edges or duplicate arrows as two decision branches", () => {
    const input = model([edge("ab", "a", "b", "flow"), edge("ac", "a", "c", "deployment")]);
    input.nodes[0].kind = "decision";
    expect(flowchartPlugin.validate(input).map((item) => item.code)).toContain("flowchart-incomplete-branch");
    input.edges[1] = edge("duplicate", "a", "b", "flow");
    expect(flowchartPlugin.validate(input).map((item) => item.code)).toContain("flowchart-incomplete-branch");
    input.edges[1] = edge("ac", "a", "c", "flow");
    expect(flowchartPlugin.validate(input).map((item) => item.code)).not.toContain("flowchart-incomplete-branch");
  });
});
