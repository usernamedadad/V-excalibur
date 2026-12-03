import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../../ir/factory";
import { buildLayoutGraph } from "../../layout/buildLayoutGraph";
import { renderExcalidrawProjection } from "./render";
import { syncExcalidrawScene } from "./sync";

function createRenderedDocument() {
  const document = createDiagramDocument({ id: "sync", kind: "class", direction: "LR" });
  document.semantic.nodes = [
    { id: "user", kind: "class", label: "User", data: { attributes: ["id: UUID"] } },
    { id: "admin", kind: "class", label: "Admin" },
  ];
  document.semantic.edges = [{ id: "inherits", kind: "inheritance", sourceId: "admin", targetId: "user", directed: true }];
  document.projections.excalidraw = renderExcalidrawProjection(document, buildLayoutGraph(document));
  return document;
}

describe("syncExcalidrawScene", () => {
  it('does not promote style shadows to semantic business nodes', async () => {
    const { applySceneStyle } = await import('@/lib/excalidraw/style/apply');
    const document = createRenderedDocument();
    const source = document.projections.excalidraw!.elements;
    const styled = applySceneStyle(source as unknown as Parameters<typeof applySceneStyle>[0], 'comic');
    const synced = syncExcalidrawScene(document, styled);
    expect(synced.semantic.nodes.map(node => node.id)).toEqual(document.semantic.nodes.map(node => node.id));
    expect(synced.semantic.edges).toEqual(document.semantic.edges);
    expect(synced.projections.excalidraw?.elements.some(e => (e.customData as any)?.vexStyleDecoration)).toBe(true);
  });
  it("writes text, deletion and moved-position locks back to IR", () => {
    const document = createRenderedDocument();
    const scene = document.projections.excalidraw!.elements
      .filter((element) => element.id !== "af-inherits-edge")
      .map((element) => ({ ...element }));
    const title = scene.find((element) => element.id === "af-user-node-title")!;
    title.text = "Account";
    const shape = scene.find((element) => element.id === "af-user-shape")!;
    shape.x = Number(shape.x) + 80;

    const synced = syncExcalidrawScene(document, scene, "2026-09-14T01:00:00.000Z");

    expect(synced.semantic.nodes.find((node) => node.id === "user")?.label).toBe("Account");
    expect(synced.semantic.edges).toHaveLength(0);
    expect(synced.constraints.locks).toContainEqual({ elementId: "user", position: true });
    expect(synced.projections.excalidraw?.semanticRevision).toBe(1);
  });

  it("maps user-created shapes and bound arrows to generic semantic elements", () => {
    const document = createRenderedDocument();
    const scene = document.projections.excalidraw!.elements.map((element) => ({ ...element }));
    scene.push({ id: "custom-box", type: "rectangle", x: 600, y: 0, width: 160, height: 80 });
    scene.push({
      id: "custom-arrow",
      type: "arrow",
      x: 0,
      y: 0,
      points: [[0, 0], [100, 0]],
      start: { id: "af-user-shape" },
      end: { id: "custom-box" },
    });

    const synced = syncExcalidrawScene(document, scene);

    expect(synced.semantic.nodes.some((node) => node.id === "user_custom-box")).toBe(true);
    expect(synced.semantic.edges).toContainEqual(expect.objectContaining({
      sourceId: "user",
      targetId: "user_custom-box",
      directed: true,
    }));
  });

  it("writes converter-created edge label edits back to the semantic edge", () => {
    const document = createRenderedDocument();
    const scene = document.projections.excalidraw!.elements.map((element) => ({ ...element }));
    scene.push({
      id: "bound-label",
      type: "text",
      text: "extends",
      containerId: "af-inherits-edge",
      customData: {
        autoflow: {
          semanticId: "inherits",
          role: "edge-label",
          schemaVersion: 2,
          semanticRevision: 0,
        },
      },
    });

    const synced = syncExcalidrawScene(document, scene);

    expect(synced.semantic.edges[0].label).toBe("extends");
  });

  it("keeps semantic revision stable for projection-only movement", () => {
    const document = createRenderedDocument();
    const scene = document.projections.excalidraw!.elements.map((element) => ({ ...element }));
    const shape = scene.find((element) => element.id === "af-user-shape")!;
    shape.x = Number(shape.x) + 40;

    const synced = syncExcalidrawScene(document, scene);

    expect(synced.revision).toBe(document.revision);
    expect(synced.constraints.locks).toContainEqual({ elementId: "user", position: true });
  });

  it("records native resize separately from movement", () => {
    const document = createRenderedDocument();
    const scene = document.projections.excalidraw!.elements.map((element) => ({ ...element }));
    const shape = scene.find((element) => element.id === "af-user-shape")!;
    shape.width = Number(shape.width) + 90;

    const synced = syncExcalidrawScene(document, scene);

    expect(synced.revision).toBe(document.revision);
    expect(synced.constraints.locks).toContainEqual({ elementId: "user", size: true });
    expect(synced.projections.excalidraw?.elements.find((element) => element.id === shape.id)?.width)
      .toBe(shape.width);
  });
});
