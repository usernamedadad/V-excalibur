import { describe, expect, it } from "vitest";
import { sceneToExcalidrawProjection } from "@/lib/scene/adapters/excalidraw";
import { stampVisualSceneRevision, visualSceneMatchesDocument } from "./projectScene";
import type { VisualDocument } from "./types";
import { sceneFromVisual } from "./toScene";
import { syncVisualExcalidrawScene } from "./syncExcalidraw";

function sample(): VisualDocument {
  return {
    schemaVersion: 1, id: "visual-1", revision: 0, title: "Editable object",
    width: 400, height: 300, abstraction: { level: "balanced", maxParts: 4, maxPathPoints: 8 },
    features: [{ id: "outline", kind: "identity", description: "轮廓", required: true }],
    parts: [
      { id: "body", role: "identity", featureIds: ["outline"],
        primitive: { kind: "shape", shape: "ellipse", x: 20, y: 30, width: 120, height: 80 } },
      { id: "caption", role: "decoration", featureIds: [],
        primitive: { kind: "text", text: "Before", x: 25, y: 150, fontSize: 16 } },
      { id: "contour", role: "decoration", featureIds: [],
        primitive: { kind: "path", points: [{ x: 200, y: 30 }, { x: 240, y: 50 }] } },
    ],
  };
}

describe("visual native edit roundtrip", () => {
  it("restores deleted source paths through native undo without accepting unknown metadata", () => {
    const source = sample();
    source.features.forEach((feature) => { feature.required = false; });
    const native = sceneToExcalidrawProjection(sceneFromVisual(source)).elements;
    const deleted = syncVisualExcalidrawScene(source, native.map((element) => ({ ...element, isDeleted: true })));
    expect(deleted.parts).toHaveLength(0);
    expect(() => syncVisualExcalidrawScene(deleted, native)).toThrow("Unknown visual part metadata");
    const history = new Map(source.parts.map((part) => [part.id, part]));
    const restored = syncVisualExcalidrawScene(deleted, native, history);
    expect(restored.parts.map((part) => part.id)).toEqual(source.parts.map((part) => part.id));
    expect(restored.parts[0].primitive).toEqual(source.parts[0].primitive);
    const foreign = structuredClone(native);
    foreign[0].customData = { visual: { documentId: "another-document", partId: source.parts[0].id } };
    expect(() => syncVisualExcalidrawScene(deleted, foreign, history)).toThrow("another document");
  });
  it("retains native rotation when rebuilding a saved visual scene", () => {
    const source = sample();
    const native = sceneToExcalidrawProjection(sceneFromVisual(source)).elements;
    native[0].angle = Math.PI / 3;
    native[2].angle = Math.PI / 4;
    const edited = syncVisualExcalidrawScene(source, native);
    const restored = sceneToExcalidrawProjection(sceneFromVisual(JSON.parse(JSON.stringify(edited)))).elements;
    expect(restored[0].angle).toBe(Math.PI / 3);
    expect(restored[2].angle).toBe(Math.PI / 4);
    expect(syncVisualExcalidrawScene(edited, restored).revision).toBe(edited.revision);
    expect(() => syncVisualExcalidrawScene(source, [{ ...native[0], angle: NaN }, ...native.slice(1)])).toThrow();
  });
  it("writes native position, text and path edits back to stable part IDs", () => {
    const source = sample();
    const native = sceneToExcalidrawProjection(sceneFromVisual(source)).elements;
    native[0] = { ...native[0], x: 45, width: 140, strokeColor: "#2563eb" };
    native[1] = { ...native[1], text: "After" };
    native[2] = { ...native[2], x: 210, points: [[0, 0], [50, 35]] };
    const edited = syncVisualExcalidrawScene(source, native);
    expect(edited.revision).toBe(1);
    expect(edited.parts.map((part) => part.id)).toEqual(["body", "caption", "contour"]);
    expect(edited.parts[0].primitive).toMatchObject({ x: 45, width: 140 });
    expect(edited.parts[1].primitive).toMatchObject({ text: "After" });
    expect(edited.parts[2].primitive).toMatchObject({ points: [{ x: 210, y: 30 }, { x: 260, y: 65 }] });
    expect(sceneFromVisual(edited).elements[0].sourceRef).toMatchObject({ semanticId: "body", revision: 1 });
    expect(syncVisualExcalidrawScene(edited, sceneToExcalidrawProjection(sceneFromVisual(edited)).elements).revision).toBe(1);
  });

  it("rejects silent loss of required features while allowing new native primitives", () => {
    const source = sample();
    const native = sceneToExcalidrawProjection(sceneFromVisual(source)).elements;
    expect(() => syncVisualExcalidrawScene(source, native.slice(1))).toThrow("Required visual feature omitted");
    const added = { id: "new", type: "rectangle", x: 10, y: 20, width: 50, height: 40 };
    const updated = syncVisualExcalidrawScene(source, [...native, added]);
    const stamped = stampVisualSceneRevision([...native, added], updated);
    expect(updated.parts.at(-1)).toMatchObject({
      id: "native-new", role: "decoration", featureIds: [],
      primitive: { kind: "shape", shape: "rectangle", x: 10, y: 20, width: 50, height: 40 },
    });
    expect(visualSceneMatchesDocument(updated, stamped)).toBe(true);
    expect(syncVisualExcalidrawScene(updated, stamped).revision).toBe(updated.revision);
    expect(syncVisualExcalidrawScene(updated, [...native, added]).parts).toHaveLength(updated.parts.length);
    expect(syncVisualExcalidrawScene(source, native.slice(0, 2)).parts.map((part) => part.id))
      .toEqual(["body", "caption"]);
  });

  it("rejects unsupported native elements and enforces the document part budget", () => {
    const source = sample();
    const native = sceneToExcalidrawProjection(sceneFromVisual(source)).elements;
    expect(() => syncVisualExcalidrawScene(source, [...native, { id: "photo", type: "image", x: 0, y: 0 }]))
      .toThrow("Unsupported native visual element");
    expect(() => syncVisualExcalidrawScene(source, [...native,
      { id: "extra-a", type: "text", text: "Note", x: 0, y: 0 },
      { id: "extra-b", type: "line", x: 0, y: 0, points: [[0, 0], [10, 10]] },
    ])).toThrow("VisualDocument part budget exceeded");
  });

  it("keeps filled closed paths editable when Excalidraw reports null roundness", () => {
    const source = sample();
    source.parts[2] = { id: "contour", role: "decoration", featureIds: [],
      primitive: { kind: "path", closed: true,
        points: [{ x: 200, y: 30 }, { x: 260, y: 30 }, { x: 230, y: 90 }] },
      style: { backgroundColor: "#ffd700", fillStyle: "solid" },
    };
    const native = sceneToExcalidrawProjection(sceneFromVisual(source)).elements;
    native[2] = { ...native[2], x: 215, roundness: null } as typeof native[2];
    const edited = syncVisualExcalidrawScene(source, native);
    expect(edited.parts[2].primitive).toMatchObject({ kind: "path", closed: true });
    if (edited.parts[2].primitive.kind !== "path") throw new Error("Expected editable path");
    expect(edited.parts[2].primitive.points[0]).toEqual({ x: 215, y: 30 });
    expect(edited.parts[2].style).toMatchObject({ backgroundColor: "#ffd700" });
    expect(edited.parts[2].style).not.toHaveProperty("roundness");
  });

  it("recognizes a newly imported filled Excalidraw polygon as a closed editable path", () => {
    const source = sample();
    const native = sceneToExcalidrawProjection(sceneFromVisual(source)).elements;
    const polygon = { id: "filled-contour", type: "line", x: 50, y: 70,
      points: [[0, 10], [40, 0], [55, 30], [0, 10]],
      backgroundColor: "#ef4444", fillStyle: "solid" };
    const edited = syncVisualExcalidrawScene(source, [...native, polygon]);
    expect(edited.parts.at(-1)).toMatchObject({ id: "native-filled-contour", role: "decoration",
      primitive: { kind: "path", closed: true,
        points: [{ x: 50, y: 80 }, { x: 90, y: 70 }, { x: 105, y: 100 }] },
      style: { backgroundColor: "#ef4444", fillStyle: "solid" } });
    const projected = sceneToExcalidrawProjection(sceneFromVisual(edited));
    expect(projected.elements.at(-1)).toMatchObject({ type: "line",
      points: [[0, 0], [40, -10], [55, 20], [0, 0]], backgroundColor: "#ef4444" });
    expect(() => syncVisualExcalidrawScene(source, [...native, { ...polygon,
      id: "bad-contour", points: [[0, 0], [20, 20], [0, 0]] }])).toThrow();
  });

  it("preserves native groups and front-to-back order while syncing edits", () => {
    const source = sample();
    const native = sceneToExcalidrawProjection(sceneFromVisual(source)).elements;
    const grouped = [
      { ...native[2], groupIds: ["object-a"] },
      { ...native[0], groupIds: ["object-a"] },
      native[1],
    ];
    const edited = syncVisualExcalidrawScene(source, grouped);
    expect(edited.parts.map((part) => part.id)).toEqual(["contour", "body", "caption"]);
    expect(edited.parts[0].groupIds).toEqual(["object-a"]);
    expect(edited.parts[1].groupIds).toEqual(["object-a"]);
    expect(sceneToExcalidrawProjection(sceneFromVisual(edited)).elements.map((element) => element.groupIds))
      .toEqual([["object-a"], ["object-a"], undefined]);
  });

  it("keeps an Excalidraw duplicate independent of its source part", () => {
    const source = sample();
    const native = sceneToExcalidrawProjection(sceneFromVisual(source)).elements;
    const copy = { ...native[0], id: "copied-body", x: 190 };
    const edited = syncVisualExcalidrawScene(source, [...native, copy]);
    expect(edited.parts.at(-1)).toMatchObject({ id: "native-copied-body",
      primitive: { kind: "shape", x: 190 } });
    const stamped = stampVisualSceneRevision([...native, copy], edited);
    expect(visualSceneMatchesDocument(edited, stamped)).toBe(true);
  });

  it("allows deleting every path from a vectorized image without resurrecting it", () => {
    const source = sample();
    source.features[0].required = false;
    const empty = syncVisualExcalidrawScene(source,
      sceneToExcalidrawProjection(sceneFromVisual(source)).elements.map((part) => ({
        ...part, isDeleted: true,
      })));
    expect(empty.parts).toEqual([]);
    expect(sceneFromVisual(empty).elements).toEqual([]);
  });
});
