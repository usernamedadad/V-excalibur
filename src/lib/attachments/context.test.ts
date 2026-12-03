import { createHash } from "crypto";
import { expect, it } from "vitest";
import { attachmentContextRevision, mergeAttachmentContext, serializeAttachmentContext } from "./context";
import { useChatStore } from "@/lib/stores/chatStore";

const empty = { contextSources: [], referenceImages: [] };
const source = (id: string) => ({ id, type: "file" as const, name: `${id}.md`, content: "Reference content" });
it("merges context without dropping existing sources or changing input objects", () => {
  const previous = { ...empty, contextSources: [source("old")] };
  expect(mergeAttachmentContext(previous, { ...empty, contextSources: [source("new")] }).contextSources).toEqual([source("old"), source("new")]);
  expect(previous.contextSources).toEqual([source("old")]);
});
it("keeps the existing six-source budget explicit and rejects duplicate identities", () => {
  expect(() => mergeAttachmentContext({ ...empty, contextSources: Array.from({ length: 6 }, (_, id) => source(String(id))) },
    { ...empty, contextSources: [source("new")] })).toThrow("最多保留6");
  expect(() => mergeAttachmentContext({ ...empty, contextSources: [source("same")] }, { ...empty, contextSources: [source("same")] })).toThrow("ID冲突");
});
it("matches server reference-only hashing and distinguishes same-timestamp context changes", async () => {
  const context = { ...empty, contextSources: [source("first")] };
  expect(await attachmentContextRevision(context)).toBe(createHash("sha256").update(serializeAttachmentContext(context)).digest("hex"));
  expect(await attachmentContextRevision(context)).not.toBe(await attachmentContextRevision({ ...empty, contextSources: [source("second")] }));
});
it("removing the final image source frees its persisted preview budget", () => {
  useChatStore.setState({ contextSources: [source("image")], uploadedImages: [{ name: "image.md", url: "data:image/png;base64,AAAA" }] });
  useChatStore.getState().removeContextSource("image");
  expect(useChatStore.getState().uploadedImages).toEqual([]);
  useChatStore.getState().resetChat();
});
