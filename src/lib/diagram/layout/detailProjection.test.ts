import { describe, expect, it } from "vitest";
import { projectSemanticDetail } from "./detailProjection";
import type { DiagramSemanticModel } from "../ir/types";

const semantic = {
  nodes: [
    { id: "core", kind: "class", label: "核心", importance: "primary" as const, data: { attributes: ["id"] } },
    { id: "note", kind: "note", label: "说明", importance: "supporting" as const },
  ],
  containers: [],
  edges: [{ id: "link", kind: "association", sourceId: "core", targetId: "note", directed: true }],
};

describe("projectSemanticDetail", () => {
  it("keeps identities, relations and structured members without mutating source semantics", () => {
    const snapshot = JSON.stringify(semantic);
    const overview = projectSemanticDetail(semantic, "overview");
    expect(overview.nodes.map((node) => node.id)).toEqual(["core", "note"]);
    expect(overview.nodes[0].data).toEqual(semantic.nodes[0].data);
    expect(overview.edges).toBe(semantic.edges);
    expect(JSON.stringify(semantic)).toBe(snapshot);
  });

  it("does not disconnect the main chain through a supporting node", () => {
    const chain: DiagramSemanticModel = {
      nodes: ["input", "bridge", "output"].map(id => ({ id, kind: "task", label: id,
        importance: id === "bridge" ? "supporting" : "primary" })),
      containers: [],
      edges: [
        { id: "consume", kind: "control", sourceId: "input", targetId: "bridge", directed: true },
        { id: "produce", kind: "control", sourceId: "bridge", targetId: "output", directed: true },
      ],
    };
    const overview = projectSemanticDetail(chain, "overview");
    expect(overview.nodes.map(node => node.id)).toEqual(["input", "bridge", "output"]);
    expect(overview.edges).toEqual(chain.edges);
  });

  it("retains unconnected roadmap tasks, containment and explicit ports", () => {
    const roadmap: DiagramSemanticModel = {
      nodes: [{ id: "task", kind: "milestone", label: "Review", importance: "supporting", parentId: "phase",
        ports: [{ id: "in", role: "input", side: "left", locked: true }], data: { track: "Delivery", order: 2 } }],
      containers: [{ id: "phase", kind: "phase", label: "Stage", data: { order: 1 } }], edges: [],
    };
    const overview = projectSemanticDetail(roadmap, "overview");
    expect(overview.nodes).toEqual(roadmap.nodes);
    expect(overview.containers).toBe(roadmap.containers);
  });

  it("retains ER keys, class signatures and ordered message payloads", () => {
    const structured: DiagramSemanticModel = {
      nodes: [{ id: "object", kind: "entity", label: "Object", data: {
        fields: [{ name: "id", primaryKey: true, nullable: false }],
        attributes: [{ name: "id", type: "string" }], methods: [{ name: "read", returnType: "string" }],
        body: "editable", members: ["member"],
      } }], containers: [],
      edges: [{ id: "message", kind: "async", sourceId: "object", targetId: "object", directed: true,
        data: { order: 1, relationRole: "call", carriesData: true } }],
    };
    const overview = projectSemanticDetail(structured, "overview");
    expect(overview.nodes[0].data).toEqual(structured.nodes[0].data);
    expect(overview.edges).toEqual(structured.edges);
  });

  it("omits only expanded prose in the projection, preserving the original", () => {
    const source = { ...semantic, nodes: [{ ...semantic.nodes[0], description: "Expanded explanation" }] };
    const overview = projectSemanticDetail(source, "overview");
    expect(overview.nodes[0].description).toBeUndefined();
    expect(source.nodes[0].description).toBe("Expanded explanation");
    expect(overview.nodes[0]).not.toBe(source.nodes[0]);
  });

  it("keeps all known information in standard and detailed views", () => {
    expect(projectSemanticDetail(semantic, "standard")).toBe(semantic);
    expect(projectSemanticDetail(semantic, "detailed")).toBe(semantic);
  });
});
