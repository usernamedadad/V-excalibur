import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../../ir/factory";
import { alignSequenceElements, prepareSequenceElements, sequenceParticipantPositions } from "./sequenceEditing";

function scene() {
  const document = createDiagramDocument({ kind: "sequence" });
  document.semantic.nodes = [
    { id: "user", kind: "participant", label: "User" },
    { id: "api", kind: "participant", label: "API" },
  ];
  document.semantic.edges = [{ id: "call", kind: "call", sourceId: "user", targetId: "api", directed: true }];
  const elements: Record<string, unknown>[] = [
    { id: "af-user-shape", type: "rectangle", x: 40, y: 40, width: 160, height: 64,
      groupIds: ["af-user-group"],
      boundElements: [{ id: "af-call-edge", type: "arrow" }], customData: data("user", "node") },
    { id: "af-api-shape", type: "rectangle", x: 350, y: 40, width: 160, height: 64,
      groupIds: ["af-api-group"],
      boundElements: [{ id: "af-call-edge", type: "arrow" }], customData: data("api", "node") },
    { id: "af-user-lifeline-guide", type: "line", x: 120, y: 104, points: [[0, 0], [0, 400]],
      customData: data("user", "decoration") },
    { id: "af-call-activation-guide", type: "rectangle", x: 424, y: 184, width: 12, height: 44,
      customData: data("call", "decoration") },
    { id: "af-call-edge", type: "arrow", x: 120, y: 184, points: [[0, 0], [310, 0]],
      startBinding: { elementId: "af-user-shape" }, endBinding: { elementId: "af-api-shape" },
      customData: data("call", "edge") },
    { id: "af-call-edge-label", type: "text", x: 250, y: 160, customData: data("call", "edge-label") },
  ];
  return { document, elements };
}

describe("sequence Excalidraw editing", () => {
  it("prepares existing sequence scenes without header-bound messages", () => {
    const { document, elements } = scene();
    const prepared = prepareSequenceElements(document, elements);
    expect(prepared.find((element) => element.id === "af-user-lifeline-guide")?.groupIds).toEqual(["af-user-group"]);
    expect(prepared.find((element) => element.id === "af-call-edge")).toMatchObject({ startBinding: null, endBinding: null });
    expect(prepared.find((element) => element.id === "af-user-shape")?.boundElements).toEqual([]);
  });

  it("keeps message time fixed while a participant moves and moves it back on undo", () => {
    const { document, elements } = scene();
    const before = prepareSequenceElements(document, elements);
    const positions = sequenceParticipantPositions(before);
    const dragged = before.map((element) => element.id === "af-user-shape"
      ? { ...element, x: 120, y: 100 } : element);
    const moved = alignSequenceElements(document, dragged, positions);
    expect(moved.find((element) => element.id === "af-call-edge")).toMatchObject({
      x: 200, y: 184, points: [[0, 0], [230, 0]],
    });
    expect(moved.find((element) => element.id === "af-call-edge-label")?.x).toBe(290);
    const restored = moved.map((element) => element.id === "af-user-shape"
      ? { ...element, x: 40, y: 40 } : element);
    const undone = alignSequenceElements(document, restored, sequenceParticipantPositions(moved));
    expect(undone.find((element) => element.id === "af-call-edge")).toMatchObject({
      x: 120, y: 184, points: [[0, 0], [310, 0]],
    });
    expect(undone.find((element) => element.id === "af-call-edge-label")?.x).toBe(250);
  });

  it("moves the target activation horizontally without changing its message time", () => {
    const { document, elements } = scene();
    const prepared = prepareSequenceElements(document, elements);
    const moved = prepared.map((element) => element.id === "af-api-shape"
      ? { ...element, x: 410, y: 100 } : element);
    const aligned = alignSequenceElements(document, moved, sequenceParticipantPositions(prepared));
    expect(aligned.find((element) => element.id === "af-call-activation-guide")).toMatchObject({ x: 484, y: 184 });
    expect(aligned.find((element) => element.id === "af-call-edge")).toMatchObject({
      x: 120, y: 184, points: [[0, 0], [370, 0]],
    });
  });

  it("clamps a header above the first message while preserving its lifeline group", () => {
    const { document, elements } = scene();
    const prepared = prepareSequenceElements(document, elements);
    const dragged = prepared.map((element) => {
      if (element.id === "af-user-shape") return { ...element, x: 120, y: 180 };
      if (element.id === "af-user-lifeline-guide") return { ...element, x: 200, y: 244 };
      return element;
    });
    const aligned = alignSequenceElements(document, dragged, sequenceParticipantPositions(prepared));
    expect(aligned.find((element) => element.id === "af-user-shape")?.y).toBe(104);
    expect(aligned.find((element) => element.id === "af-user-lifeline-guide")?.y).toBe(168);
    expect(aligned.find((element) => element.id === "af-call-edge")).toMatchObject({
      x: 200, y: 184, points: [[0, 0], [230, 0]],
    });
  });
});

function data(semanticId: string, role: string) {
  return { autoflow: { semanticId, role, schemaVersion: 2, semanticRevision: 0 } };
}
