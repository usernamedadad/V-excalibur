import { describe, expect, it } from "vitest";
import type { DiagramSemanticModel } from "../ir/types";
import { evaluateModuleStructure, validateModuleStructure } from "./moduleStructure";

const model: DiagramSemanticModel = {
  nodes: [{ id: "a", kind: "service", label: "Collector", parentId: "inner" },
    { id: "b", kind: "service", label: "Archive", parentId: "second" }],
  containers: [{ id: "first", kind: "module", label: "Station" },
    { id: "inner", kind: "host", label: "Host", parentId: "first" },
    { id: "second", kind: "module", label: "Archive system" }],
  edges: [],
};

describe("shared module completeness", () => {
  it("finds detached nested modules and reports actionable IDs", () => {
    expect(evaluateModuleStructure(model)).toMatchObject({ componentCount: 2, detachedModuleIds: ["first", "second"] });
    expect(validateModuleStructure(model, "architecture").map((item) => item.code))
      .toEqual(["semantic-disconnected-components", "semantic-detached-module"]);
  });
  it("accepts a real nested interface without forcing redundant host edges", () => {
    const connected = structuredClone(model);
    connected.edges.push({ id: "publish", kind: "data", sourceId: "a", targetId: "b", directed: true });
    expect(validateModuleStructure(connected, "architecture")).toEqual([]);
    expect(evaluateModuleStructure(connected).componentCount).toBe(1);
  });
  it("does not apply the connected-module contract to class catalogs", () => {
    expect(validateModuleStructure(model, "class")).toEqual([]);
  });
});
