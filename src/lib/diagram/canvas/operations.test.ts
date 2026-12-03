import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { selectedSemanticIds, setDiagramLocks, updateDiagramPresentation } from "./operations";

describe("diagram canvas operations", () => {
  it("maps an Excalidraw selection to stable semantic IDs", () => {
    const elements = [
      element("shape", "service"), element("label", "service"), element("edge", "request"),
    ];
    expect(selectedSemanticIds(elements, { shape: true, label: true, edge: false })).toEqual(["service"]);
  });

  it("adds and removes typed locks without changing semantic revision", () => {
    const document = createDiagramDocument({ id: "locks" });
    const locked = setDiagramLocks(document, ["service"], "position", true, "2026-09-15T10:00:00.000Z");
    const unlocked = setDiagramLocks(locked, ["service"], "position", false);
    expect(locked.constraints.locks).toEqual([{ elementId: "service", position: true }]);
    expect(locked.revision).toBe(document.revision);
    expect(unlocked.constraints.locks).toEqual([]);
  });

  it("switches diagram grammar and detail level as a semantic revision", () => {
    const document = createDiagramDocument({ id: "presentation", kind: "generic" });
    const updated = updateDiagramPresentation(document, { kind: "architecture", detailLevel: "detailed" });
    expect(updated).toMatchObject({ kind: "architecture", revision: 1, intent: { kind: "architecture", detailLevel: "detailed" } });
  });
});

function element(id: string, semanticId: string) {
  return { id, customData: { autoflow: { semanticId, role: "node", schemaVersion: 2, semanticRevision: 0 } } };
}
