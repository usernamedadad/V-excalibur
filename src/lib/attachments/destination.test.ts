import { expect, it } from "vitest";
import { createHash } from "crypto";
import { attachmentProjectRevision, defaultAttachmentDestination, destinationUnavailable, type AttachmentTarget } from "./destination";
import type { ProjectRecord } from "@/lib/shared/types";
import type { AttachmentTask } from "./task";

const task: AttachmentTask = { kind: "auto_image", mode: "excalidraw", prompt: "", item: { id: "ref", name: "ref.png" } };
const target: AttachmentTarget = { allowInsert: true, capture: async () => ({ commit: async () => {} }) };

it("defaults AI image results to supported current-canvas insertion", () => {
  expect(defaultAttachmentDestination(task, target)).toBe("insert");
  expect(defaultAttachmentDestination(task, { ...target, allowInsert: false })).toBe("replace");
  expect(defaultAttachmentDestination(task)).toBe("new");
  const diagram: AttachmentTask = { kind: "diagram", mode: "excalidraw", prompt: "diagram", items: [] };
  expect(defaultAttachmentDestination(diagram, target)).toBe("new");
  expect(defaultAttachmentDestination(diagram, target, { capture: async () => ({ commit: async () => {} }) })).toBe("context");
});

it("allows new projects everywhere, current-canvas images only through an explicit native adapter", () => {
  expect(destinationUnavailable(task, "new", undefined)).toBeUndefined();
  expect(destinationUnavailable(task, "replace", undefined)).toBeTruthy();
  expect(destinationUnavailable(task, "replace", target)).toBeUndefined();
  expect(destinationUnavailable(task, "insert", target)).toBeUndefined();
  expect(destinationUnavailable(task, "insert", { ...target, allowInsert: false })).toBeTruthy();
  expect(destinationUnavailable({ kind: "diagram", mode: "excalidraw", prompt: "diagram", items: [] }, "replace", target)).toBeTruthy();
});

it("matches server content hashing and distinguishes same-timestamp changes", async () => {
  const project = { id: "p", updatedAt: "2026-10-05T00:00:00.000Z", name: "before" } as ProjectRecord;
  const digest = await attachmentProjectRevision(project);
  expect(digest).toBe(createHash("sha256").update(JSON.stringify(project)).digest("hex"));
  expect(await attachmentProjectRevision({ ...project, name: "after" })).not.toBe(digest);
});

it("opts in to current conversation only for diagram context, never raster or vector composition", () => {
  const contextTarget = { capture: async () => ({ commit: async () => {} }) };
  const diagram: AttachmentTask = { kind: "diagram", mode: "mermaid", prompt: "Diagram", items: [] };
  expect(destinationUnavailable(diagram, "context", undefined, true, contextTarget)).toBeUndefined();
  expect(destinationUnavailable(diagram, "context", undefined)).toBeTruthy();
  expect(destinationUnavailable(task, "context", target, true, contextTarget)).toBeTruthy();
  expect(destinationUnavailable(diagram, "insert", target, true, contextTarget)).toBeTruthy();
});
