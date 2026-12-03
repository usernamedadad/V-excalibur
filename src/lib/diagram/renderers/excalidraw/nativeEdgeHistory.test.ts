import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../../ir/factory";
import { buildLayoutGraph } from "../../layout/buildLayoutGraph";
import { renderExcalidrawProjection } from "./render";
import { NativeEdgeHistory } from "./nativeEdgeHistory";
import { syncExcalidrawScene } from "./sync";

function fixture() {
  const doc = createDiagramDocument({ id: "native-history", kind: "architecture" });
  doc.semantic.nodes = [{ id: "client", kind: "client", label: "客户端" }, { id: "service", kind: "service", label: "服务" }];
  doc.semantic.edges = [{ id: "request", kind: "call", sourceId: "client", targetId: "service", directed: true,
    label: "业务调用", importance: "primary", data: { relationRole: "call", carriesData: true, protocol: "HTTPS" } }];
  doc.projections.excalidraw = renderExcalidrawProjection(doc, buildLayoutGraph(doc));
  return { doc, scene: structuredClone(doc.projections.excalidraw.elements), history: new NativeEdgeHistory() };
}

describe("native relationship history", () => {
  it("restores the exact stable relation across deletion, undo, redo and serialized saving", () => {
    const { doc, scene, history } = fixture();
    const deleted = scene.filter(e => e.id !== "af-request-edge");
    const first = syncExcalidrawScene(doc, deleted, undefined, history);
    expect(first.semantic.edges).toEqual([]);
    const undone = syncExcalidrawScene(first, scene, undefined, history);
    expect(undone.semantic.edges).toEqual(doc.semantic.edges);
    expect(undone.revision).toBe(first.revision + 1);
    const redone = syncExcalidrawScene(undone, deleted, undefined, history);
    expect(redone.semantic.edges).toEqual([]);
    const restored = syncExcalidrawScene(redone, scene, undefined, history);
    expect(JSON.parse(JSON.stringify(restored)).semantic.edges).toEqual(doc.semantic.edges);
    expect(syncExcalidrawScene(restored, scene, undefined, history).revision).toBe(restored.revision);
  });

  it("preserves the latest edited label and unrelated content when restoring", () => {
    const { doc, scene, history } = fixture();
    doc.semantic.edges[0].label = "已修改调用";
    const deleted = syncExcalidrawScene(doc, scene.filter(e => e.id !== "af-request-edge"), undefined, history);
    deleted.semantic.nodes[0].description = "仍需保留的说明";
    const restored = syncExcalidrawScene(deleted, scene, undefined, history);
    expect(restored.semantic.edges).toEqual(doc.semantic.edges);
    expect(restored.semantic.nodes[0].description).toBe("仍需保留的说明");
  });

  it("does not accept foreign IDs or revive a relation after document replacement", () => {
    const { doc, scene, history } = fixture();
    const deleted = syncExcalidrawScene(doc, scene.filter(e => e.id !== "af-request-edge"), undefined, history);
    const foreign = scene.map(e => e.id === "af-request-edge" ? { ...e, id: "foreign-arrow" } : e);
    const ignored = syncExcalidrawScene(deleted, foreign, undefined, history);
    expect(ignored.semantic.edges).toEqual([]);
    const replaced = structuredClone(ignored);
    expect(syncExcalidrawScene(replaced, scene, undefined, history).semantic.edges).toEqual([]);
  });

  it("does not restore an edge whose endpoint is still deleted", () => {
    const { doc, scene, history } = fixture();
    const deleted = syncExcalidrawScene(doc, scene.filter(e => !["af-request-edge", "af-client-shape"].includes(String(e.id))), undefined, history);
    expect(syncExcalidrawScene(deleted, scene.filter(e => e.id !== "af-client-shape"), undefined, history).semantic.edges).toEqual([]);
  });
});
