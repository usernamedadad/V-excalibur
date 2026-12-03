import { describe, expect, it } from "vitest";
import type { ProjectRecord } from "@/lib/shared/types";
import { migrateLegacyProject, withMigratedDiagram } from "./migrateLegacy";

const baseProject: ProjectRecord = {
  id: "project_test",
  name: "Legacy",
  createdAt: "2026-09-14T00:00:00.000Z",
  updatedAt: "2026-09-14T00:00:00.000Z",
  direction: "TD",
  lastMode: "excalidraw",
};

describe("legacy project migration", () => {
  it("migrates editable Excalidraw nodes and bindings", () => {
    const project: ProjectRecord = {
      ...baseProject,
      excalidrawData: {
        elements: [
          { id: "a", type: "rectangle", x: 0, y: 0, label: { text: "Gateway" } },
          { id: "b", type: "rectangle", x: 200, y: 0, label: { text: "Service" } },
          { id: "edge", type: "arrow", x: 100, y: 20, startBinding: { elementId: "a" }, endBinding: { elementId: "b" } },
        ],
      },
    };

    const result = migrateLegacyProject(project, "2026-09-14T01:00:00.000Z");

    expect(result.status).toBe("migrated");
    expect(result.document?.semantic.nodes).toHaveLength(2);
    expect(result.document?.semantic.edges).toHaveLength(1);
    expect(result.document?.projections.excalidraw?.elements).toHaveLength(3);
  });

  it("preserves unbound edges in the projection and reports a warning", () => {
    const result = migrateLegacyProject({
      ...baseProject,
      skeletonElements: [
        { id: "a", type: "rectangle", x: 0, y: 0 },
        { id: "edge", type: "arrow", x: 0, y: 0, start: { id: "a" }, end: { id: "missing" } },
      ],
    }, "2026-09-14T01:00:00.000Z");

    expect(result.document?.semantic.edges).toHaveLength(0);
    expect(result.document?.diagnostics[0]?.code).toBe("migration-unbound-edge");
  });

  it("recognizes a Mermaid-only project without pretending it has parsed semantics", () => {
    const result = migrateLegacyProject({ ...baseProject, lastMode: "mermaid", mermaidCode: "classDiagram\nA <|-- B" });

    expect(result.document?.kind).toBe("class");
    expect(result.document?.semantic.nodes).toHaveLength(0);
    expect(result.document?.projections.mermaid?.lossy).toBe(true);
  });

  it("does not remigrate a valid v2 document", () => {
    const migrated = withMigratedDiagram(baseProject, "2026-09-14T01:00:00.000Z");
    const result = migrateLegacyProject(migrated);

    expect(result.status).toBe("not-needed");
  });
});
