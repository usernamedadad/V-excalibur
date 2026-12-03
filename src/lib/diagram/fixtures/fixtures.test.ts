import { describe, expect, it } from "vitest";
import { coreGenerationFixtures } from "./coreCases";
import { editFixtures } from "./editCases";
import { professionalGenerationFixtures } from "./professionalCases";
import { generalityFixtures } from "./generalityCases";

describe("diagram benchmark fixtures", () => {
  const generationFixtures = [...coreGenerationFixtures, ...professionalGenerationFixtures];

  it("contains the agreed baseline volume", () => {
    expect(generationFixtures).toHaveLength(30);
    expect(editFixtures).toHaveLength(15);
  });

  it("uses unique ids and valid edit references", () => {
    const generationIds = generationFixtures.map((fixture) => fixture.id);
    const editIds = editFixtures.map((fixture) => fixture.id);

    expect(new Set(generationIds).size).toBe(generationIds.length);
    expect(new Set(editIds).size).toBe(editIds.length);
    for (const fixture of editFixtures) {
      expect(generationIds).toContain(fixture.baseFixtureId);
    }
  });

  it("covers every initially planned diagram family", () => {
    const kinds = new Set(generationFixtures.map((fixture) => fixture.kind));
    for (const kind of [
      "flowchart",
      "swimlane",
      "architecture",
      "network",
      "data-flow",
      "data-pipeline",
      "class",
      "er",
      "sequence",
      "state",
      "activity",
      "mindmap",
      "organization",
      "bpmn",
    ]) {
      expect(kinds).toContain(kind);
    }
  });

  it("keeps a domain-diverse generality suite separate from example-specific tuning", () => {
    expect(generalityFixtures).toHaveLength(12);
    expect(new Set(generalityFixtures.map((fixture) => fixture.domain)).size).toBe(12);
    expect(generalityFixtures.every((fixture) => fixture.requiredConcepts.length >= 3)).toBe(true);
    expect(generalityFixtures.every((fixture) => fixture.requiredRelations.length >= 2)).toBe(true);
    expect(generalityFixtures.some((fixture) => /RAG|微服务/i.test(fixture.prompt))).toBe(false);
  });
});
