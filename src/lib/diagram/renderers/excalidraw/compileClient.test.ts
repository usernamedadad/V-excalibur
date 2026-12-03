import { describe, expect, it, vi } from "vitest";
import { createDiagramDocument } from "../../ir/factory";
import { compileEditableExcalidraw } from "./compileClient";
import { applySkeletonToExcalidraw } from "@/lib/converter/applyElements";
import { markReferenceImage } from "@/lib/excalidraw/referenceLayer";

vi.mock("@/lib/converter/applyElements", () => ({
  applySkeletonToExcalidraw: vi.fn(async (elements: Record<string, unknown>[]) => ({ elements })),
}));
// Browser font readiness is verified in the real editor; keep native package out of Node unit tests.
vi.mock("./textMeasurements", () => ({
  measureExcalidrawText: vi.fn(async () => ({ nodes: {}, canvas: {} })),
}));

describe("compileEditableExcalidraw incremental layout", () => {
  it("preserves a user's explicit native font choice when recompiling", async () => {
    const document = createDiagramDocument({ kind: "flowchart" });
    document.semantic.nodes = [{ id: "task", kind: "step", label: "Mixed 中文 2026" }];
    const compiled = await compileEditableExcalidraw(document);
    const title = compiled.document.projections.excalidraw!.elements.find(element => element.id === "af-task-node-title")!;
    title.fontFamily = 3;
    const recompiled = await compileEditableExcalidraw(compiled.document);
    expect(recompiled.elements.find(element => element.id === title.id)?.fontFamily).toBe(3);
  });
  it("rejects a pre-cancelled task before conversion", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(compileEditableExcalidraw(createDiagramDocument({ kind: "flowchart" }), controller.signal))
      .rejects.toMatchObject({ name: "AbortError" });
  });

  it("rejects cancellation during asynchronous native conversion", async () => {
    const controller = new AbortController();
    const document = createDiagramDocument({ kind: "flowchart" });
    document.semantic.nodes = [{ id: "task", kind: "process", label: "Task" }];
    vi.mocked(applySkeletonToExcalidraw).mockImplementationOnce(async () => {
      controller.abort();
      return { elements: [] };
    });
    await expect(compileEditableExcalidraw(document, controller.signal))
      .rejects.toMatchObject({ name: "AbortError" });
    expect(document.projections.excalidraw).toBeUndefined();
  });
  it("keeps unrelated semantic nodes at their current canvas coordinates", async () => {
    const document = createDiagramDocument({ id: "local-recompile", kind: "flowchart", direction: "LR" });
    document.semantic.nodes = [
      { id: "changed", kind: "step", label: "更新后的节点" },
      { id: "stable", kind: "step", label: "不相关节点" },
    ];
    document.semantic.edges = [];
    const reference = markReferenceImage({ id: "ref", type: "image", x: 950, y: 100, width: 30, height: 30, fileId: "file" }, document.id);
    document.projections.excalidraw = { semanticRevision: 0, updatedAt: "2026-10-05", elements: [], files: { file: { dataURL: "unchanged" } } };
    const currentElements = [
      nodeElement("changed", 100, 100),
      nodeElement("stable", 700, 320),
      reference,
    ];

    const result = await compileEditableExcalidraw(document, undefined, {
      affectedIds: ["changed"],
      previousElements: currentElements,
    });
    const stable = result.elements.find((element) => element.id === "af-stable-shape");

    expect(stable).toMatchObject({ x: 700, y: 320 });
    expect(result.document.constraints.locks).toEqual([]);
    const snapshot = result.document.projections.excalidraw!.elements.find((element) => element.id === "af-stable-shape")!;
    expect(snapshot).not.toBe(stable);
    stable!.y = 999;
    expect(snapshot.y).toBe(320);
    expect(result.elements.find(element => element.id === "ref")).toEqual(reference);
    expect(result.elements.findIndex(element => element.id === "ref")).toBe(result.elements.findIndex(element => element.id === "af-stable-shape") + 1);
    expect(result.document.projections.excalidraw?.files).toEqual(document.projections.excalidraw.files);
  });

  it("does not let an archived projection overwrite the current Excalidraw geometry", async () => {
    const document = createDiagramDocument({ id: "drawio-to-excalidraw", kind: "flowchart", direction: "LR" });
    document.semantic.nodes = [{ id: "task", kind: "process", label: "Task" }];
    document.constraints.locks = [{ elementId: "task", position: true }];
    document.projections.excalidraw = {
      semanticRevision: 0, updatedAt: "2026-09-01T00:00:00.000Z", elements: [nodeElement("task", 40, 80)],
    };
    document.projections.drawio = {
      semanticRevision: 1, updatedAt: "2026-09-02T00:00:00.000Z",
      xml: '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>'
        + '<mxCell id="af-task-shape" parent="1" vertex="1" autoflowSemanticId="task" autoflowRole="node"><mxGeometry x="420" y="260" width="180" height="80" as="geometry"/></mxCell>'
        + '</root></mxGraphModel>',
    };
    const compiled = await compileEditableExcalidraw(document);
    expect(compiled.elements.find((element) => element.id === "af-task-shape"))
      .toMatchObject({ x: 40, y: 80 });
    expect(compiled.document.projections.drawio).toEqual(document.projections.drawio);
  });
});

function nodeElement(semanticId: string, x: number, y: number) {
  return {
    id: `af-${semanticId}-shape`,
    type: "rectangle",
    x,
    y,
    width: 180,
    height: 80,
    customData: { autoflow: { semanticId, role: "node", schemaVersion: 2, semanticRevision: 0 } },
  };
}
