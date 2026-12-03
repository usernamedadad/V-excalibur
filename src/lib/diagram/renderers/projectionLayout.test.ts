import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { compileDiagramLayout } from "../layout/compileLayout";

import { renderExcalidrawProjection } from "./excalidraw/render";
import { latestProjectionLayout } from "./projectionLayout";

describe("shared cross-editor geometry", () => {
  it("caches exact content but invalidates manual moves with unchanged revision/timestamp", async () => {
    const document = createDiagramDocument({ id: "cache-geometry", kind: "flowchart", direction: "LR" });
    document.semantic.nodes = [{ id: "task", kind: "process", label: "Task" }];
    document.projections.excalidraw = {
      semanticRevision: 0, updatedAt: "2026-09-01T00:00:00.000Z",
      elements: [{ id: "af-task-shape", type: "rectangle", x: 40, y: 80, width: 160, height: 70,
        customData: { autoflow: { semanticId: "task", role: "node", schemaVersion: 2, semanticRevision: 0 } } }],
    };
    const first = await latestProjectionLayout(document);
    first!.nodes[0].x = -999;
    expect((await latestProjectionLayout(structuredClone(document)))?.nodes[0].x).toBe(40);
    document.projections.excalidraw.elements[0].x = 420;
    expect((await latestProjectionLayout(document))?.nodes[0].x).toBe(420);
    document.constraints.horizontalGap = 123;
    expect((await latestProjectionLayout(document))?.horizontalGap).toBe(123);
  });
  it("keeps an Excalidraw resize when recompiling the canvas", async () => {
    const document = createDiagramDocument({ id: "resized-excalidraw", kind: "flowchart", direction: "LR" });
    document.semantic.nodes = [{ id: "task", kind: "process", label: "Task" }];
    document.constraints.locks = [{ elementId: "task", position: true, size: true }];
    document.projections.excalidraw = {
      semanticRevision: 0, updatedAt: "2026-09-03T00:00:00.000Z",
      elements: [{ id: "af-task-shape", type: "rectangle", x: 120, y: 90, width: 280, height: 120,
        customData: { autoflow: { semanticId: "task", role: "node", schemaVersion: 2, semanticRevision: 0 } } }],
    };
    const previous = await latestProjectionLayout(document);
    const compiled = await compileDiagramLayout(document, { previous, preferWorker: false });
    expect(compiled.graph.nodes[0]).toMatchObject({ x: 120, y: 90, width: 280, height: 120 });
    expect(renderExcalidrawProjection(document, compiled.graph).elements.find(element => element.id === "af-task-shape")).toMatchObject({width:280,height:120});
  });
});
