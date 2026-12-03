import { describe, expect, it } from "vitest";
import { generationDetail, preserveDiagramTitle } from "./generationPreferences";
import { createDiagramDocument } from "../ir/factory";
import type { ProjectRecord } from "../../shared/types";

const base: ProjectRecord = { id: "p", name: "p", direction: "TD", lastMode: "excalidraw", createdAt: "", updatedAt: "" };
describe("generation preferences", () => {
  it("allows the Excalidraw overview default while preserving existing document choices", () => {
    expect(generationDetail(base, "overview")).toBe("overview");
    expect(generationDetail({ ...base, diagramDocument: createDiagramDocument() }, "overview")).toBe("standard");
  });
  it("defaults legacy projects to standard and respects document or user preferences", () => {
    expect(generationDetail(null)).toBe("standard");
    expect(generationDetail(base)).toBe("standard");
    const project = { ...base, diagramDocument: createDiagramDocument({ detailLevel: "detailed" }) };
    expect(generationDetail(project)).toBe("detailed");
    expect(generationDetail({ ...project, generationDetailLevel: "overview" })).toBe("overview");
  });
  it("protects the current diagram title without mutating or changing generated structure", () => {
    const old = createDiagramDocument({ title: "Keep" });
    old.semantic.nodes = [{ id: "a", label: "A", kind: "task" }];
    const next = createDiagramDocument({ title: "New", detailLevel: "overview" });
    const updated = preserveDiagramTitle(next, old);
    expect(updated.intent).toMatchObject({ title: "Keep", detailLevel: "overview" });
    expect(updated.semantic).toBe(next.semantic);
    expect(next.intent.title).toBe("New");
    expect(preserveDiagramTitle(next, createDiagramDocument({ title: "Empty" }))).toBe(next);
  });
});
