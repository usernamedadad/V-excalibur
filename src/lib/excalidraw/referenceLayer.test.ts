import { expect, it } from "vitest";
import { isReferenceImage, markReferenceImage, retainReferenceImages, validateReferenceFiles } from "./referenceLayer";
import { sceneToExcalidrawProjection } from "@/lib/scene/adapters/excalidraw";
import { sceneFromVisual } from "@/lib/visual/toScene";
import { syncVisualExcalidrawScene } from "@/lib/visual/syncExcalidraw";
import { visualSceneMatchesDocument, stampVisualSceneRevision } from "@/lib/visual/projectScene";
import type { VisualDocument } from "@/lib/visual/types";

const document: VisualDocument = { schemaVersion: 1, id: "owner", revision: 0, title: "Test", width: 200, height: 100,
  abstraction: { level: "balanced", maxParts: 1 }, features: [],
  parts: [{ id: "body", role: "decoration", featureIds: [], primitive: { kind: "shape", shape: "rectangle", x: 0, y: 0, width: 50, height: 30 } }] };
const native = () => sceneToExcalidrawProjection(sceneFromVisual(document)).elements;
const image = () => markReferenceImage({ id: "ref", type: "image", fileId: "file", x: 250, y: 40, width: 100, height: 80 }, document.id);
const files = { file: { id: "file", mimeType: "image/png", dataURL: "data:image/png;base64,AAAA" } };

it("accepts owned rasters without changing visual parts, revisions or path budgets", () => {
  const elements = [...native(), image()];
  expect(visualSceneMatchesDocument(document, elements)).toBe(true);
  expect(syncVisualExcalidrawScene(document, elements)).toEqual(document);
  expect(stampVisualSceneRevision(elements, document).at(-1)).toEqual(image());
  expect(syncVisualExcalidrawScene(document, [...native(), { ...image(), x: 300, angle: 0.4 }])).toEqual(document);
  expect(syncVisualExcalidrawScene(document, [...native(), { ...image(), isDeleted: true }])).toEqual(document);
});

it("does not ignore arbitrary images, foreign documents or disguised semantic metadata", () => {
  for (const invalid of [markReferenceImage(image(), "other"), { ...image(), type: "rectangle" },
    { ...image(), x: NaN }, { ...image(), fileId: undefined },
    { ...image(), customData: { ...(image().customData as object), visual: { documentId: "owner" } } }]) {
    expect(() => isReferenceImage(invalid, "owner")).toThrow();
    expect(visualSceneMatchesDocument(document, [...native(), invalid])).toBe(false);
    expect(() => syncVisualExcalidrawScene(document, [...native(), invalid])).toThrow();
  }
  expect(() => syncVisualExcalidrawScene(document, [...native(), { id: "untracked", type: "image" }])).toThrow();
  expect(() => syncVisualExcalidrawScene(document, [...native(), image(), image()])).toThrow("duplicate");
});

it("preserves reference position, rotation, group IDs and stacking through recompilation", () => {
  const ref = { ...image(), angle: 1, groupIds: ["group"] };
  const node = { id: "node", type: "rectangle" }, extra = { id: "extra", type: "text" };
  expect(retainReferenceImages([node, extra], [ref, node], "owner")).toEqual([ref, node, extra]);
  expect(retainReferenceImages([node, extra], [node, ref, extra], "owner")).toEqual([node, ref, extra]);
  expect(retainReferenceImages([], [node, ref], "owner")).toEqual([ref]);
  expect(retainReferenceImages([node], [node, { ...ref, isDeleted: true }], "owner")[1].isDeleted).toBe(true);
  expect(() => retainReferenceImages([{ id: "ref" }], [ref], "owner")).toThrow("conflicts");
});

it("validates image file identity, supported MIME and original 1MB budget", () => {
  expect(() => validateReferenceFiles([image()], files, "owner")).not.toThrow();
  for (const invalid of [{}, { file: { ...files.file, id: "other" } },
    { file: { ...files.file, dataURL: "data:image/svg+xml;base64,AAAA" } },
    { file: { ...files.file, dataURL: `data:image/png;base64,${"AAAA".repeat(350_000)}` } }]) {
    expect(() => validateReferenceFiles([image()], invalid, "owner")).toThrow();
  }
  expect(() => validateReferenceFiles([{ ...image(), isDeleted: true }], {}, "owner")).not.toThrow();
});
