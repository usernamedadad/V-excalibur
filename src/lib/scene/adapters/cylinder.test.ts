import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../../diagram/ir/factory";
import { buildLayoutGraph } from "../../diagram/layout/buildLayoutGraph";
import { layoutGraphFromExcalidrawProjection } from "../../diagram/renderers/excalidraw/projectionLayout";
import { syncExcalidrawScene } from "../../diagram/renderers/excalidraw/sync";
import { sceneFromDiagram } from "../fromDiagram";
import { sceneToExcalidrawProjection } from "./excalidraw";

describe("editable semantic database symbol", () => {
  it.each(["database", "cache", "object-storage"])("projects %s with a grouped body/cap and stable binding bounds", kind => {
    const document = createDiagramDocument({ id: "database-symbol", kind: "architecture" });
    document.semantic.nodes = [{ id: "store", kind, label: "持久化存储" }, { id: "api", kind: "service", label: "API" }];
    document.semantic.edges = [{ id: "write", kind: "call", sourceId: "api", targetId: "store", directed: true }];
    const layout = buildLayoutGraph(document);
    const store = layout.nodes.find(node => node.id === "store")!;
    const scene = sceneFromDiagram(document, layout);
    expect(scene.elements.find(element => element.id === "af-store-shape")).toMatchObject({ type: "shape", shape: "cylinder" });
    const projection = sceneToExcalidrawProjection(scene);
    const parts = projection.elements.filter(element => String(element.id).startsWith("af-store"));
    expect(parts).toHaveLength(4);
    expect(parts.map(part => part.type)).toEqual(["rectangle", "line", "ellipse", "text"]);
    expect(parts.every(part => JSON.stringify(part.groupIds) === JSON.stringify(parts[0].groupIds))).toBe(true);
    expect(parts[0]).toMatchObject({ x: store.x, y: store.y, width: store.width, height: store.height,
      strokeColor: "transparent", backgroundColor: "transparent" });
    const body = parts[1].points as number[][];
    expect(body[0]).toEqual(body.at(-1));
    expect(body.length).toBeLessThan(25);
    expect(parts.some(part => part.type === "image")).toBe(false);

    document.projections.excalidraw = projection;
    const moved = projection.elements.map(part => String(part.id).startsWith("af-store")
      ? { ...part, x: Number(part.x) + 30, y: Number(part.y) + 20 } : part);
    const saved = syncExcalidrawScene(document, moved);
    expect(saved.semantic).toEqual(document.semantic);
    expect(saved.constraints.locks).toContainEqual(expect.objectContaining({ elementId: "store", position: true }));
    const reopened = JSON.parse(JSON.stringify(saved));
    expect(layoutGraphFromExcalidrawProjection(reopened).nodes.find(node => node.id === "store"))
      .toMatchObject({ x: store.x + 30, y: store.y + 20, width: store.width, height: store.height });
    expect(reopened.projections.excalidraw.elements).toEqual(saved.projections.excalidraw?.elements);
  });

  it("keeps ER entities as field-bearing rectangles instead of replacing them with cylinders", () => {
    const document = createDiagramDocument({ id: "entity", kind: "er" });
    document.semantic.nodes = [{ id: "users", kind: "entity", label: "Users", data: { fields: ["id: UUID"] } }];
    expect(sceneFromDiagram(document, buildLayoutGraph(document)).elements[0])
      .toMatchObject({ shape: "rectangle", style: { roundness: null } });
  });
});
