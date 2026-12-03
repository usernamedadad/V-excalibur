import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../../ir/factory";
import { repairNativeEdgeLabels } from "./labelEditing";
import { syncExcalidrawScene } from "./sync";

function sample() {
  const document = createDiagramDocument({ id: "native-labels", kind: "flowchart", direction: "LR" });
  document.semantic.nodes = [{ id: "a", kind: "process", label: "A" }, { id: "b", kind: "process", label: "B" }];
  document.semantic.edges = [{ id: "e", kind: "flow", sourceId: "a", targetId: "b", directed: true, label: "调用" }];
  const element = (id: string, semanticId: string, role: string, type: string, x: number, y: number, width: number, height: number) =>
    ({ id, type, x, y, width, height, customData: { autoflow: { semanticId, role, schemaVersion: 2, semanticRevision: 0 } } });
  const elements = [element("a", "a", "node", "rectangle", 0, 0, 100, 70),
    element("b", "b", "node", "rectangle", 300, 0, 100, 70),
    { ...element("e", "e", "edge", "arrow", 100, 35, 200, 0), points: [[0, 0], [200, 0]], startBinding: { elementId: "a" }, endBinding: { elementId: "b" } },
    { ...element("label", "e", "edge-label", "text", 140, 26, 60, 18), text: "调用", fontFamily: 5, fontSize: 13, strokeColor: "#123456" },
    element("af-e-label-backing", "e", "decoration", "rectangle", 136, 24, 68, 22)];
  document.projections.excalidraw = { semanticRevision: document.revision, updatedAt: document.updatedAt, elements };
  return { document, elements };
}

describe("native edit label avoidance", () => {
  it("repairs a post-drag overlap using actual text dimensions while leaving paths, content and fonts intact", () => {
    const { document, elements } = sample();
    const moved = structuredClone(elements); moved[0].x = 110;
    const before = structuredClone(moved), result = repairNativeEdgeLabels(document, moved);
    expect(moved).toEqual(before);
    expect(result.slice(0, 3)).toEqual(before.slice(0, 3));
    expect(result[3].x).not.toBe(before[3].x);
    expect(result[3]).toMatchObject({ text: "调用", fontFamily: 5, fontSize: 13, strokeColor: "#123456", width: 60, height: 18 });
    expect(Number(result[4].x) - Number(result[3].x)).toBe(-4);
    expect(Number(result[4].y) - Number(result[3].y)).toBe(-2);
    const saved = syncExcalidrawScene(document, result);
    expect(saved.semantic).toEqual(document.semantic);
    expect(repairNativeEdgeLabels(saved, saved.projections.excalidraw!.elements)).toBe(saved.projections.excalidraw!.elements);
  });

  it("retains a manually positioned label through a later node drag and saved document", () => {
    const { document, elements } = sample();
    const edited = structuredClone(elements); edited[3].x = 10;
    const pinned = repairNativeEdgeLabels(document, edited);
    expect(pinned[3].x).toBe(10);
    expect(pinned[3].customData).toMatchObject({ autoflow: { labelPositionLocked: true } });
    const saved = syncExcalidrawScene(document, pinned);
    const dragged = structuredClone(saved.projections.excalidraw!.elements); dragged[0].x = 5;
    expect(repairNativeEdgeLabels(saved, dragged)[3]).toEqual(dragged[3]);
  });

  it("finds a free position beside a gap narrower than the native label after dragging", () => {
    const { document, elements } = sample();
    const moved = structuredClone(elements) as Record<string, unknown>[]; moved[0].x = 165; moved[1].x = 300;
    moved[2].x = 265;
    moved[2].points = [[0, 0], [17.5, 0], [17.5, -18], [35, -18]];
    moved[3].x = 245;
    document.projections.excalidraw!.elements[3].x = 245;
    const result = repairNativeEdgeLabels(document, moved);
    expect(Number(result[3].y) > 72 || Number(result[3].y) + 18 < -2).toBe(true);
    expect(result[2]).toEqual(moved[2]);
  });

  it("preserves user locks and leaves geometry-only undo/reopen unchanged when there is no collision", () => {
    const { document, elements } = sample();
    const moved = structuredClone(elements); moved[0].x = -10;
    expect(repairNativeEdgeLabels(document, moved)).toBe(moved);
    const locked = structuredClone(elements) as Record<string, unknown>[];
    locked[0].x = 110; locked[3].locked = true;
    expect(repairNativeEdgeLabels(document, locked)).toBe(locked);
  });
});
