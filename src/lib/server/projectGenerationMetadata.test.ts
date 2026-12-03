import { describe, expect, it } from "vitest";
import { projectGenerationUpdates } from "./projectGenerationMetadata";
import { createDiagramDocument } from "../diagram/ir/factory";
import type { ProjectRecord } from "../shared/types";
import { withMermaidTitle } from "../mermaidMetadata";

const project: ProjectRecord = { id: "p", name: "Untitled", nameSource: "initial", direction: "TD",
  lastMode: "excalidraw", createdAt: "2026-10-05", updatedAt: "2026-10-05" };
const document = createDiagramDocument({ title: "Architecture" });
document.semantic.nodes = [{ id: "entry", kind: "service", label: "Entry" }];

describe("generated title ownership", () => {
  it("names an initially unnamed project from the accepted document", () => {
    expect(projectGenerationUpdates(project, { diagramDocument: document, generatedTitle: document.intent.title }))
      .toMatchObject({ name: "Architecture", nameSource: "generated", diagramDocument: document });
  });
  it("uses the same policy for Mermaid metadata", () => {
    expect(projectGenerationUpdates(project, { mermaidCode: withMermaidTitle("flowchart TD", "Workflow"), generatedTitle: "Workflow" }))
      .toMatchObject({ name: "Workflow", nameSource: "generated" });
  });
  it.each(["generated", "user", undefined] as const)("protects %s ownership including legacy projects", nameSource => {
    const current = { ...project, nameSource, name: "Keep this" };
    const changes = { diagramDocument: document, generatedTitle: document.intent.title };
    expect(projectGenerationUpdates(current, changes)).toEqual({ diagramDocument: document });
  });
  it("protects a rename completed during model generation and keeps identical saves a no-op", () => {
    const rename = projectGenerationUpdates(project, { name: "User title" });
    const renamed = { ...project, ...rename };
    expect(projectGenerationUpdates(renamed, { diagramDocument: document, generatedTitle: document.intent.title })).not.toHaveProperty("name");
    expect(projectGenerationUpdates(project, { name: project.name })).toEqual({ name: project.name });
  });
  it("does not rename from empty documents, missing titles or preference-only saves", () => {
    expect(projectGenerationUpdates(project, { diagramDocument: createDiagramDocument({ title: "Empty" }) }))
      .not.toHaveProperty("name");
    expect(projectGenerationUpdates(project, { generationDetailLevel: "overview" }))
      .toEqual({ generationDetailLevel: "overview" });
    expect(projectGenerationUpdates(project, { mermaidCode: "flowchart TD" })).not.toHaveProperty("name");
    expect(projectGenerationUpdates(project, { diagramDocument: document })).not.toHaveProperty("name");
    expect(projectGenerationUpdates(project, { generatedTitle: "Final" })).not.toHaveProperty("generatedTitle");
  });
});
