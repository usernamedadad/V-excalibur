import { describe, expect, it } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import type { DiagramDocument } from "../ir/types";
import { compileDiagramLayout } from "../layout/compileLayout";
import type { RoleRelationContract } from "./evaluateRoleRelations";
import { evaluateSemanticCompleteness, SEMANTIC_COMPLETENESS_VERSION } from "./evaluateSemanticCompleteness";
import type { GenerationFixture } from "./types";

const archiveFixture: GenerationFixture = { id: "archive", kind: "architecture", locale: "en", prompt: "archive",
  requiredConcepts: ["Portal", "Service", "Archive", "Host"],
  requiredRelations: [["Portal", "Service"], ["Service", "Host"]], conceptMatchMode: "labels", relationMaxHops: 1 };
const archiveContracts: RoleRelationContract[] = [
  { source: "Portal", target: "Service", roles: ["call"], maxHops: 1 },
  { source: "Service", target: "Portal", roles: ["return"], maxHops: 1 },
  { source: "Service", target: "Host", roles: ["deployment"], maxHops: 1 },
];

function archiveDocument() {
  const document = createDiagramDocument({ kind: "architecture" });
  document.semantic.containers = [{ id: "host", kind: "compute-host", label: "Host" }];
  document.semantic.nodes = [
    { id: "portal", kind: "client", label: "Portal" },
    { id: "service", kind: "service", label: "Service", parentId: "host" },
    { id: "archive", kind: "storage", label: "Archive" },
  ];
  document.semantic.edges = [
    { id: "request", kind: "call", sourceId: "portal", targetId: "service", directed: true },
    { id: "response", kind: "data", sourceId: "service", targetId: "portal", directed: true,
      data: { carriesData: true, responseTo: "request" } },
    { id: "query", kind: "call", sourceId: "service", targetId: "archive", directed: true },
  ];
  return document;
}

async function evaluate(fixture: GenerationFixture, document: DiagramDocument, contracts: RoleRelationContract[] = []) {
  const compiled = await compileDiagramLayout(document, { preferWorker: false });
  return evaluateSemanticCompleteness(fixture, document, compiled.report, contracts);
}

describe("semantic completeness v3", () => {
  it("accepts verified host membership and correlated data response", async () => {
    const report = await evaluate(archiveFixture, archiveDocument(), archiveContracts);
    expect(report.version).toBe(SEMANTIC_COMPLETENESS_VERSION);
    expect(report.checks.filter((item) => !item.passed)).toEqual([]);
    expect(report.automatedGatePassed).toBe(true);
    expect(report.acceptance).toBe("automated-structural-gate-not-full-acceptance");
  });

  it("does not accept a generic group as deployment evidence", async () => {
    const document = archiveDocument();
    document.semantic.containers[0].kind = "module";
    const report = await evaluate(archiveFixture, document, archiveContracts);
    expect(report.checks).toContainEqual(expect.objectContaining({ code: "required-relations-v3", passed: false }));
    expect(report.automatedGatePassed).toBe(false);
  });

  it("does not infer a return from an arbitrary reverse data edge", async () => {
    const document = archiveDocument();
    document.semantic.edges[1].data = undefined;
    const report = await evaluate(archiveFixture, document, archiveContracts);
    expect(report.checks).toContainEqual(expect.objectContaining({ code: "role-contracts-v3", passed: false }));
  });

  it("rejects a detached populated module even when required labels exist", async () => {
    const document = archiveDocument();
    document.semantic.containers.push({ id: "ops", kind: "module", label: "Operations" });
    document.semantic.nodes.push({ id: "monitor", kind: "service", label: "Monitor", parentId: "ops" });
    const report = await evaluate(archiveFixture, document, archiveContracts);
    expect(report.structure.detachedModuleIds).toContain("ops");
    expect(report.checks).toContainEqual(expect.objectContaining({ code: "semantic-components-v3", passed: false }));
  });

  it("checks every flow branch instead of one primary backbone", async () => {
    const document = createDiagramDocument({ kind: "flowchart" });
    document.semantic.nodes = [
      { id: "s", kind: "start", label: "Start" }, { id: "d", kind: "decision", label: "Valid?" },
      { id: "a", kind: "process", label: "Accept" }, { id: "b", kind: "process", label: "Revise" },
      { id: "e", kind: "end", label: "End" },
    ];
    document.semantic.edges = [["s", "d"], ["d", "a"], ["d", "b"], ["a", "e"], ["b", "e"]]
      .map(([sourceId, targetId], index) => ({ id: `f${index}`, kind: "flow", sourceId, targetId, directed: true }));
    const fixture: GenerationFixture = { id: "review", kind: "flowchart", locale: "en", prompt: "review",
      requiredConcepts: ["Start", "Valid?", "Accept", "Revise", "End"], requiredRelations: [["Start", "Valid?"], ["Valid?", "Accept"]],
      conceptMatchMode: "labels", relationMaxHops: 1 };
    expect((await evaluate(fixture, document)).automatedGatePassed).toBe(true);
    document.semantic.edges[4].targetId = "b";
    const broken = await evaluate(fixture, document);
    expect(broken.checks).toContainEqual(expect.objectContaining({ code: "flow-exit-reachability-v3", passed: false }));
  });

  it("works for an unrelated domain without aliases or domain templates", async () => {
    const document = createDiagramDocument({ kind: "architecture" });
    document.semantic.containers = [{ id: "station", kind: "module", label: "Ground station" }];
    document.semantic.nodes = [
      { id: "antenna", kind: "device", label: "Antenna", parentId: "station" },
      { id: "decoder", kind: "service", label: "Decoder", parentId: "station" },
      { id: "catalog", kind: "storage", label: "Star catalog" },
    ];
    document.semantic.edges = [
      { id: "signal", kind: "data", sourceId: "antenna", targetId: "decoder", directed: true },
      { id: "publish", kind: "data", sourceId: "decoder", targetId: "catalog", directed: true },
    ];
    const fixture: GenerationFixture = { id: "astronomy", kind: "architecture", locale: "en", prompt: "astronomy",
      requiredConcepts: ["Antenna", "Decoder", "Star catalog"], requiredRelations: [["Antenna", "Decoder"], ["Decoder", "Star catalog"]],
      conceptMatchMode: "labels", relationMaxHops: 1 };
    expect((await evaluate(fixture, document)).automatedGatePassed).toBe(true);
  });
});
