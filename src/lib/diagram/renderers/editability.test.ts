import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { buildLayoutGraph } from "../layout/buildLayoutGraph";
import { renderExcalidrawProjection } from "./excalidraw/render";
import { syncExcalidrawScene } from "./excalidraw/sync";




import { parseDiagramDocument } from "../ir/schema";


function fixture() {
  const document = createDiagramDocument({ id: "editable", kind: "class", direction: "LR" });
  document.semantic.nodes = [
    { id: "repo", kind: "class", label: "VeryLongRepositoryNameThatMustWrapWithoutLosingItsOriginalSpelling<T>",
      description: "Keep this description", importance: "primary",
      ports: [{ id: "out", role: "output" }],
      data: { attributes: [{ name: "cache", type: "Map<Key,VeryLongValueTypeWithGenericArguments>", visibility: "private", note: "retain" }],
        methods: [{ name: "find", parameters: [{ name: "id", type: "UUID", note: "identifier" }], returnType: "Promise<Item<T>>", visibility: "public", static: true }] } },
    { id: "item", kind: "entity", label: "Item", data: { fields: [
      { name: "id", type: "UUID", primaryKey: true, foreignKey: true, nullable: false, reference: "Parent.id" },
    ] } },
  ];
  document.semantic.edges = [{ id: "relation", sourceId: "repo", sourcePortId: "out", targetId: "item",
    kind: "association", directed: false, data: { sourceCardinality: "1", targetCardinality: "0..*" } }];
  document.semantic.data = { purpose: "roundtrip" };
  const graph = buildLayoutGraph(document);
  document.projections.excalidraw = renderExcalidrawProjection(document, graph);

  return document;
}

describe("structured editable roundtrips", () => {
  it("keeps one stable text element per multiline title/member", () => {
    const elements = fixture().projections.excalidraw!.elements;
    expect(new Set(elements.map((element) => element.id)).size).toBe(elements.length);
    expect(elements.filter((element) => String(element.id).startsWith("af-repo-node-title"))).toHaveLength(1);
    expect(elements.filter((element) => String(element.id).startsWith("af-repo-member"))).toHaveLength(2);
    expect(elements.find((element) => element.id === "af-repo-node-title")?.text).toContain("\n");
  });

  it("does not change structured Excalidraw semantics or revision on an untouched save", () => {
    const document = fixture();
    const synced = syncExcalidrawScene(document, document.projections.excalidraw!.elements);
    expect(synced.semantic).toEqual(document.semantic);
    expect(synced.revision).toBe(0);
  });

  it("writes field/method edits while preserving unknown metadata and parameter objects", () => {
    const document = fixture();
    const scene = structuredClone(document.projections.excalidraw!.elements);
    const field = scene.find((element) => element.id === "af-item-member-100")!;
    field.text = "PK FK recordId: string [nullable]";
    const method = scene.find((element) => element.id === "af-repo-member-200")!;
    method.text = "+ find(key: string): Promise<Item<T>>";
    const synced = syncExcalidrawScene(document, scene);
    expect(synced.semantic.nodes[1].data?.fields).toEqual([
      { name: "recordId", type: "string", primaryKey: true, foreignKey: true, nullable: true, reference: "Parent.id" },
    ]);
    expect(synced.semantic.nodes[0].data?.methods).toEqual([
      { name: "find", parameters: [{ name: "key", type: "string", note: "identifier" }], returnType: "Promise<Item<T>>", visibility: "public", static: true },
    ]);
    expect(document.semantic.nodes[1].data?.fields).not.toEqual(synced.semantic.nodes[1].data?.fields);
  });

  it("persists deleted structured members and continues editing after a serialized reopen", () => {
    const document = fixture();
    const scene = structuredClone(document.projections.excalidraw!.elements)
      .filter((element) => element.id !== "af-item-member-100");
    const saved = parseDiagramDocument(JSON.parse(JSON.stringify(syncExcalidrawScene(document, scene))));
    expect(saved.semantic.nodes[1].data?.fields).toEqual([]);
    expect(saved.semantic.nodes[0].data?.methods).toHaveLength(1);
    const reopenedScene = structuredClone(saved.projections.excalidraw!.elements);
    reopenedScene.find((element) => element.id === "af-repo-member-200")!.text = "+ find(key: string): Promise<Item<T>>";
    const edited = syncExcalidrawScene(saved, reopenedScene);
    expect(edited.semantic.nodes[0].data?.methods).toEqual([
      { name: "find", parameters: [{ name: "key", type: "string", note: "identifier" }],
        returnType: "Promise<Item<T>>", visibility: "public", static: true },
    ]);
    expect(edited.semantic.nodes[1].data?.fields).toEqual([]);
  });

  it("keeps a user-drawn shape's bound label editable across saves", () => {
    const document = fixture();
    const scene = structuredClone(document.projections.excalidraw!.elements);
    scene.push({ id: "custom-box", type: "rectangle", x: 600, y: 0, width: 160, height: 80 });
    scene.push({ id: "custom-label", type: "text", containerId: "custom-box", text: "Review" });
    const saved = parseDiagramDocument(JSON.parse(JSON.stringify(syncExcalidrawScene(document, scene))));
    expect(saved.semantic.nodes.find((node) => node.id === "user_custom-box")?.label).toBe("Review");
    const reopenedScene = structuredClone(saved.projections.excalidraw!.elements);
    reopenedScene.find((element) => element.id === "custom-label")!.text = "Approved";
    const renamed = syncExcalidrawScene(saved, reopenedScene);
    expect(renamed.semantic.nodes.find((node) => node.id === "user_custom-box")?.label).toBe("Approved");
    const withoutLabel = reopenedScene.filter((element) => element.id !== "custom-label");
    expect(syncExcalidrawScene(saved, withoutLabel).semantic.nodes.find((node) => node.id === "user_custom-box")?.label).toBe("");
  });

  it("ignores tombstones and updates reconnects without retaining invalid ports", () => {
    const document = fixture();
    const scene = structuredClone(document.projections.excalidraw!.elements);
    scene.push({ id: "new-node", type: "rectangle" });
    const arrow = scene.find((element) => element.id === "af-relation-edge")!;
    arrow.startBinding = { elementId: "new-node" };
    const synced = syncExcalidrawScene(document, scene);
    expect(synced.semantic.edges[0].sourceId).toBe("user_new-node");
    expect(synced.semantic.edges[0].sourcePortId).toBeUndefined();
    expect(scene.find((element) => element.id === "new-node")?.customData).toBeUndefined();
    arrow.isDeleted = true;
    expect(syncExcalidrawScene(document, scene).semantic.edges).toHaveLength(0);
  });

  it("uses owner-side diamonds and dashed hollow realization arrows", () => {
    const document = fixture();
    document.semantic.edges = [
      { id: "owns", kind: "composition", sourceId: "repo", targetId: "item", directed: true },
      { id: "implements", kind: "realization", sourceId: "repo", targetId: "item", directed: true },
    ];
    const graph = buildLayoutGraph(document);
    const elements = renderExcalidrawProjection(document, graph).elements;
    expect(elements.find((element) => element.id === "af-owns-edge"))
      .toMatchObject({ startArrowhead: "diamond", endArrowhead: null });
    expect(elements.find((element) => element.id === "af-implements-edge"))
      .toMatchObject({ strokeStyle: "dashed", endArrowhead: "triangle_outline" });

  });
});
