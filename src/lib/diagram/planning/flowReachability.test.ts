import { describe, expect, it } from "vitest";
import type { DiagramSemanticModel } from "../ir/types";
import { evaluateFlowReachability, validateFlowReachability } from "./flowReachability";

function flow(pairs: string[][]): DiagramSemanticModel {
  return { nodes: ["s", "d", "a", "b", "e"].map((id) => ({ id, label: id,
    kind: id === "s" ? "start" : id === "e" ? "end" : id === "d" ? "decision" : "process" })),
  containers: [], edges: pairs.map(([sourceId, targetId], index) => ({ id: `r${index}`, sourceId, targetId, kind: "flow", directed: true })) };
}

describe("all-branch flow reachability", () => {
  it("accepts both sides of a diamond without demanding one backbone cover both", () => {
    expect(validateFlowReachability(flow([["s", "d"], ["d", "a"], ["d", "b"], ["a", "e"], ["b", "e"]]))).toEqual([]);
  });
  it("accepts a retry cycle that has a real exit", () => {
    expect(validateFlowReachability(flow([["s", "d"], ["d", "a"], ["a", "b"], ["b", "d"], ["d", "e"]]))).toEqual([]);
  });
  it("detects a reachable closed loop even when another branch reaches the end", () => {
    expect(evaluateFlowReachability(flow([["s", "d"], ["d", "a"], ["a", "b"], ["b", "a"], ["d", "e"]])).trapped).toEqual(["a", "b"]);
  });
  it("does not treat disconnected components as new entry points when a start is explicit", () => {
    expect(evaluateFlowReachability(flow([["s", "d"], ["d", "e"], ["a", "b"], ["b", "e"]])).unreachable).toEqual(["a", "b"]);
  });
  it("ignores data edges and missing endpoints as control evidence", () => {
    const value = flow([["s", "d"], ["d", "a"], ["a", "e"], ["d", "b"], ["b", "missing"]]);
    value.edges[3].kind = "data";
    expect(evaluateFlowReachability(value)).toMatchObject({ unreachable: ["b"], trapped: ["b"] });
  });
  it("supports multiple explicit starts and ends", () => {
    const value = flow([["s", "d"], ["d", "e"], ["a", "b"]]);
    value.nodes.find((node) => node.id === "a")!.kind = "start";
    value.nodes.find((node) => node.id === "b")!.kind = "end";
    expect(validateFlowReachability(value)).toEqual([]);
  });
});
