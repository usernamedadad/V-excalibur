import { describe, expect, it } from "vitest";
import { sceneToExcalidrawProjection } from "../scene/adapters/excalidraw";
import { assertSceneDocument } from "../scene/validate";
import { sceneFromVisual } from "./toScene";
import type { VisualDocument } from "./types";
import { assertVisualDocument } from "./validate";

function sample(): VisualDocument {
  return {
    schemaVersion: 1, id: "visual-mark", revision: 2, title: "可编辑标志",
    width: 480, height: 320,
    abstraction: { level: "balanced", maxParts: 4, maxPathPoints: 8 },
    features: [
      { id: "silhouette", kind: "identity", description: "识别轮廓", required: true },
      { id: "center", kind: "structure", description: "中心层级", required: true },
    ],
    parts: [
      { id: "body", role: "identity", featureIds: ["silhouette"],
        primitive: { kind: "shape", shape: "ellipse", x: 80, y: 40, width: 320, height: 240 },
        style: { backgroundColor: "#ffffff", strokeColor: "#1f2937" } },
      { id: "mark", parentId: "body", role: "structure", featureIds: ["center"],
        primitive: { kind: "path", points: [{ x: 160, y: 160 }, { x: 240, y: 90 }, { x: 320, y: 160 }], closed: true },
        style: { strokeColor: "#2563eb", strokeWidth: 3 } },
      { id: "caption", role: "decoration", featureIds: [],
        primitive: { kind: "text", text: "AutoFlow", x: 185, y: 255, fontSize: 18 } },
    ],
  };
}

describe("VisualDocument shared Scene foundation", () => {
  it("keeps identity, hierarchy and editable native primitives across Scene projection", () => {
    const document = sample();
    const scene = sceneFromVisual(document);
    assertSceneDocument(scene);
    expect(scene.elements.map((element) => element.id)).toEqual(["visual-body", "visual-mark", "visual-caption"]);
    expect(scene.elements[1]).toMatchObject({
      type: "connector", directed: false,
      sourceRef: { kind: "visual", semanticId: "mark", parentId: "body" },
      points: [{ x: 160, y: 160 }, { x: 240, y: 90 }, { x: 320, y: 160 }, { x: 160, y: 160 }],
    });
    const projection = sceneToExcalidrawProjection(scene);
    expect(projection.elements.map((element) => element.type)).toEqual(["ellipse", "line", "text"]);
    expect(projection.elements[1].customData).toMatchObject({
      visual: { documentId: document.id, partId: "mark", revision: 2, parentId: "body" },
    });
    expect(projection.elements.every((element) => element.type !== "image")).toBe(true);
  });

  it("rejects omitted required features, invalid hierarchy and configurable budget overruns", () => {
    const missing = sample();
    missing.parts[0].featureIds = [];
    expect(() => assertVisualDocument(missing)).toThrow("Required visual feature omitted");

    const cycle = sample();
    cycle.parts[0].parentId = "mark";
    expect(() => assertVisualDocument(cycle)).toThrow("Cyclic visual hierarchy");

    const overBudget = sample();
    overBudget.abstraction.maxPathPoints = 2;
    expect(() => assertVisualDocument(overBudget)).toThrow("Invalid visual path");

    const decorationOnly = sample();
    decorationOnly.parts[0].role = "decoration";
    expect(() => assertVisualDocument(decorationOnly)).toThrow("Required visual feature has wrong part role");
  });

  it("links required visual features to observations and stable input sources", () => {
    const document = sample();
    document.sources = [{ id: "reference", kind: "image", name: "reference.png", assetId: "asset-1" }];
    document.observations = [
      { id: "outline", sourceId: "reference", description: "圆形外轮廓", basis: "observed",
        region: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 } },
      { id: "mark", sourceId: "reference", description: "中心线条", basis: "observed" },
    ];
    document.features[0].evidenceIds = ["outline"];
    document.features[1].evidenceIds = ["mark"];
    expect(() => assertVisualDocument(document)).not.toThrow();
    expect(sceneFromVisual(document).elements).toHaveLength(3);

    document.features[1].evidenceIds = [];
    expect(() => assertVisualDocument(document)).toThrow("Missing or invalid visual feature evidence");
    document.features[1].evidenceIds = ["mark"];
    document.observations[0].sourceId = "missing";
    expect(() => assertVisualDocument(document)).toThrow("Invalid visual observation");
    document.observations[0].sourceId = "reference";
    document.observations[0].region!.width = 1.1;
    expect(() => assertVisualDocument(document)).toThrow("Invalid visual observation region");
  });

  it("rejects style fields that could override Scene geometry or IDs", () => {
    const document = sample();
    document.parts[0].style = { strokeColor: "#2563eb", x: 999 } as typeof document.parts[0]["style"];
    expect(() => assertVisualDocument(document)).toThrow("Invalid visual part style");
  });

  it("rejects unknown model-produced primitives and unsupported shapes", () => {
    const document = sample();
    document.parts[0].primitive = { kind: "bitmap", x: 10, y: 10 } as unknown as typeof document.parts[0]["primitive"];
    expect(() => assertVisualDocument(document)).toThrow("Invalid visual primitive");
    const invalidShape = { kind: "shape", shape: "star", x: 10, y: 10, width: 50, height: 50 };
    document.parts[0].primitive = invalidShape as unknown as typeof document.parts[0]["primitive"];
    expect(() => assertVisualDocument(document)).toThrow("Invalid visual shape");
  });

  it("rejects invisible fill on an open path and degenerate closed polygons", () => {
    const document = sample();
    document.parts[1].style = { backgroundColor: "#ffd700", fillStyle: "solid" };
    document.parts[1].primitive = { kind: "path", closed: false,
      points: [{ x: 160, y: 160 }, { x: 240, y: 90 }, { x: 320, y: 160 }] };
    expect(() => assertVisualDocument(document)).toThrow("must be closed");
    document.parts[1].primitive = { kind: "path", closed: true,
      points: [{ x: 160, y: 160 }, { x: 240, y: 90 }, { x: 160, y: 160 }] };
    expect(() => assertVisualDocument(document)).toThrow("Invalid closed visual path");
  });
});
