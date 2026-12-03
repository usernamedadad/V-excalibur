import { describe, expect, it } from "vitest";
import { ensureExcalidrawProjectionMetadata } from "./metadata";

describe("ensureExcalidrawProjectionMetadata", () => {
  it("inherits edge metadata onto converter-created bound labels", () => {
    const elements = ensureExcalidrawProjectionMetadata([
      {
        id: "edge",
        type: "arrow",
        customData: {
          autoflow: { semanticId: "calls", role: "edge", schemaVersion: 2, semanticRevision: 0 },
        },
      },
      { id: "label", type: "text", text: "calls", containerId: "edge" },
    ], 3);

    expect(elements[0].customData?.autoflow?.semanticRevision).toBe(3);
    expect(elements[1].customData?.autoflow).toEqual({
      semanticId: "calls",
      role: "edge-label",
      schemaVersion: 2,
      semanticRevision: 3,
    });
  });

  it("does not tag unrelated user text", () => {
    const [text] = ensureExcalidrawProjectionMetadata([
      { id: "note", type: "text", text: "note", containerId: null },
    ], 1);

    expect(text.customData).toBeUndefined();
  });
});
