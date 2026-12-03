import type { ProjectRecord } from "../shared/types";
import { normalizeDiagramTitle } from "../mermaidMetadata";

/** Server-side arbitration protects renames made while an AI request is running. */
export function projectGenerationUpdates(current: ProjectRecord,
  input: Partial<ProjectRecord> & { generatedTitle?: string }): Partial<ProjectRecord> {
  const { generatedTitle, ...changes } = input;
  if (changes.name !== undefined && changes.name !== current.name) return { ...changes, nameSource: "user" };
  // Unknown legacy ownership is protected, not guessed from a default-name string.
  if (current.nameSource !== "initial") return changes;
  // Drafts, imports and autosaves are not accepted AI completions.
  const normalized = generatedTitle ? normalizeDiagramTitle(generatedTitle) : "";
  return normalized ? { ...changes, name: normalized, nameSource: "generated" } : changes;
}
