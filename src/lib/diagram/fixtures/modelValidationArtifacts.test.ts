import { afterEach, expect, it, vi } from "vitest";
import { acquireValidationDocument, artifactDirectory } from "./modelValidationArtifacts";
import type { GenerationFixture } from "./types";

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it("gives simultaneous validation runs distinct evidence directories", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-22T00:00:00Z"));
  const directories = Array.from({ length: 8 }, () => artifactDirectory());
  expect(new Set(directories).size).toBe(8);
  expect(directories.every((directory) => directory.includes("2026-09-22T00-00-00-000Z-"))).toBe(true);
});

const fixture: GenerationFixture = { id: "missing-response-fixture", kind: "flowchart", locale: "en",
  prompt: "Draw a review process", requiredConcepts: [], requiredRelations: [] };

it.each([
  ["MODEL_REPLAY_DIR", "MODEL_RESPONSE_REPLAY_DIR"],
  ["MODEL_RESPONSE_REPLAY_DIR", "MODEL_REPAIR_SEED_DIR"],
  ["MODEL_REPLAY_DIR", "MODEL_REPAIR_SEED_DIR"],
])("rejects ambiguous replay modes %s and %s before touching evidence", async (first, second) => {
  vi.stubEnv(first, "first-source");
  vi.stubEnv(second, "second-source");
  await expect(acquireValidationDocument(fixture, artifactDirectory())).rejects.toThrow("not multiple sources");
});

it("fails closed on missing captured responses without requiring live credentials", async () => {
  vi.stubEnv("MODEL_REPLAY_DIR", "");
  vi.stubEnv("MODEL_RESPONSE_REPLAY_DIR", artifactDirectory());
  vi.stubEnv("LLM_API_KEY", "");
  await expect(acquireValidationDocument(fixture, artifactDirectory())).rejects.toThrow(/ENOENT/);
});
