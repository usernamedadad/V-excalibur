import { describe, expect, it, vi } from "vitest";
import { applySkeletonToExcalidraw } from "../converter/applyElements";
import { compileEditableVisual } from "./compileClient";
import type { VisualDocument } from "./types";
import { markReferenceImage } from "@/lib/excalidraw/referenceLayer";

vi.mock("../converter/applyElements", () => ({
  applySkeletonToExcalidraw: vi.fn(async (elements: Record<string, unknown>[]) => ({
    elements: elements.map((element) => ({ ...element, strokeWidth: 2 })),
  })),
}));

describe("compileEditableVisual", () => {
  it("projects editable parts with stable visual metadata", async () => {
    const document: VisualDocument = {
      schemaVersion: 1, id: "visual-edit", revision: 2, title: "Mark",
      width: 200, height: 100, abstraction: { level: "balanced" },
      features: [{ id: "identity", kind: "identity", description: "主体", required: true }],
      parts: [{ id: "body", role: "identity", featureIds: ["identity"], style: { strokeWidth: 0 },
        primitive: { kind: "shape", shape: "ellipse", x: 20, y: 15, width: 90, height: 50 } }],
    };

    const elements = await compileEditableVisual(document);

    expect(applySkeletonToExcalidraw).toHaveBeenCalledOnce();
    expect(elements).toHaveLength(1);
    expect(elements[0]).toMatchObject({
      id: "visual-body", type: "ellipse", x: 20, y: 15,
      strokeWidth: 0,
      customData: { visual: { documentId: "visual-edit", partId: "body", revision: 2 } },
    });
    const reference = markReferenceImage({ id: "ref", type: "image", x: 150, y: 30, width: 30, height: 30, fileId: "file" }, document.id);
    const recompiled = await compileEditableVisual({ ...document, revision: 3 }, [reference, ...elements]);
    expect(recompiled[0]).toEqual(reference);
    expect(recompiled[1].customData).toMatchObject({ visual: { revision: 3 } });
  });
});
