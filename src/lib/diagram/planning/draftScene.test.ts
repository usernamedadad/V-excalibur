import { describe, expect, it } from "vitest";
import { sceneEditSignature } from "./draftScene";

describe("editable draft scene", () => {
  it("detects Excalidraw edits and deletions before replacing a draft", () => {
    const draft = [{ id: "node-1", version: 1, versionNonce: 7, isDeleted: false }];
    const before = sceneEditSignature(draft);
    expect(sceneEditSignature([{ ...draft[0] }])).toBe(before);
    expect(sceneEditSignature([{ ...draft[0], version: 2 }])).not.toBe(before);
    expect(sceneEditSignature([{ ...draft[0], isDeleted: true }])).not.toBe(before);
    expect(sceneEditSignature([...draft, { id: "new", version: 1 }])).not.toBe(before);
  });
});
