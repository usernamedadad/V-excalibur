import { describe, expect, it } from "vitest";
import { sceneToExcalidrawProjection } from "../scene/adapters/excalidraw";
import { sceneFromVisual } from "./toScene";
import { stampVisualSceneRevision, visualSceneMatchesDocument } from "./projectScene";
import { syncVisualExcalidrawScene } from "./syncExcalidraw";
import type { VisualDocument } from "./types";

const document: VisualDocument = {
  schemaVersion: 1, id: "visual-project", revision: 0, title: "Editable object",
  width: 300, height: 200, abstraction: { level: "balanced" },
  features: [{ id: "shape", kind: "identity", description: "轮廓", required: true }],
  parts: [{ id: "body", role: "identity", featureIds: ["shape"],
    primitive: { kind: "shape", shape: "ellipse", x: 20, y: 30, width: 120, height: 80 } }],
};

describe("visual project native scene cache", () => {
  it("accepts only native elements from the current visual document revision", () => {
    const elements = sceneToExcalidrawProjection(sceneFromVisual(document)).elements;
    expect(visualSceneMatchesDocument(document, elements)).toBe(true);
    expect(visualSceneMatchesDocument({ ...document, revision: 1 }, elements)).toBe(false);
    expect(visualSceneMatchesDocument(document, [...elements, { id: "untracked", type: "rectangle" }])).toBe(false);
    expect(visualSceneMatchesDocument(document, [])).toBe(false);
  });

  it("stamps saved geometry with the new revision for reload and preserves source metadata", () => {
    const elements = sceneToExcalidrawProjection(sceneFromVisual(document)).elements;
    const edited = [{ ...elements[0], x: 45 }];
    const updated = syncVisualExcalidrawScene(document, edited);
    const stored = stampVisualSceneRevision(edited, updated);

    expect(updated.revision).toBe(1);
    expect(updated.parts[0].primitive).toMatchObject({ x: 45 });
    expect(visualSceneMatchesDocument(updated, stored)).toBe(true);
    expect(stored[0].customData).toMatchObject({
      visual: { documentId: document.id, partId: "body", revision: 1 },
      autoflow: { semanticRevision: 1 },
    });
    expect(elements[0].customData).toMatchObject({ visual: { revision: 0 } });
  });
});
