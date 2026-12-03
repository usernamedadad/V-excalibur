import { afterEach, expect, it, vi } from "vitest";
import { executeAttachmentTask } from "./execute";
import { createProject, updateProject, deleteProject } from "@/lib/projectApi";
import { resolveHomeAttachments } from "@/lib/resolveHomeAttachments";

vi.mock("@/lib/projectApi", () => ({ createProject: vi.fn(), updateProject: vi.fn(), deleteProject: vi.fn().mockResolvedValue({}) }));
vi.mock("@/lib/resolveHomeAttachments", () => ({ resolveHomeAttachments: vi.fn() }));
vi.mock("@/lib/local/attachmentImage", () => ({ commitPreparedImage: vi.fn() }));
vi.mock("./destination", async importOriginal => ({...await importOriginal<typeof import("./destination")>(), attachmentProjectRevision: vi.fn().mockResolvedValue("revision")}));
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });
const options = () => ({ signal: new AbortController().signal, direction: "TD" as const, detailLevel: "standard" as const });
it.each(['excalidraw', 'mermaid'] as const)("persists the full %s prompt and navigates using a short URL", async mode => {
  vi.mocked(resolveHomeAttachments).mockResolvedValue({ contextSources: [], referenceImages: [] });
  vi.mocked(createProject).mockResolvedValue({ id: "own-new-project" } as Awaited<ReturnType<typeof createProject>>);
  const prompt = '中文绘图需求'.repeat(900);
  const result = await executeAttachmentTask({ kind: "diagram", items: [], mode, prompt }, options());
  expect(updateProject).toHaveBeenCalledWith("own-new-project", expect.objectContaining({ prompt }), expect.objectContaining({ signal: expect.any(AbortSignal) }));
  expect(result).toBe(`/canvas/${mode}?project=own-new-project&generate=1`);
});
it("does not create after cancelled ingestion and deletes only its own failed new project", async () => {
  const controller = new AbortController();
  vi.mocked(resolveHomeAttachments).mockImplementation(async () => { controller.abort(); return { contextSources: [], referenceImages: [] }; });
  await expect(executeAttachmentTask({ kind: "diagram", items: [], mode: "mermaid", prompt: "text" }, { ...options(), signal: controller.signal })).rejects.toThrow();
  expect(createProject).not.toHaveBeenCalled();
  vi.mocked(resolveHomeAttachments).mockResolvedValue({ contextSources: [], referenceImages: [] });
  vi.mocked(createProject).mockResolvedValue({ id: "own-new-project" } as Awaited<ReturnType<typeof createProject>>);
  vi.mocked(updateProject).mockRejectedValueOnce(new Error("save failed"));
  await expect(executeAttachmentTask({ kind: "diagram", items: [], mode: "mermaid", prompt: "text" }, options())).rejects.toThrow("save failed");
  expect(deleteProject).toHaveBeenCalledWith("own-new-project", expect.objectContaining({ signal: expect.any(AbortSignal) }));
});

it("reads current conversation references once, without creating a project or implicitly generating", async () => {
  const context = { contextSources: [{ id: "doc", type: "file" as const, name: "note.md", content: "Reference" }], referenceImages: [] };
  vi.mocked(resolveHomeAttachments).mockResolvedValue(context);
  const contextCommit = vi.fn();
  expect(await executeAttachmentTask({ kind: "diagram", items: [], mode: "mermaid", prompt: "Modify" },
    { ...options(), destination: "context", contextCommit })).toBe("");
  expect(contextCommit).toHaveBeenCalledWith(context, expect.any(AbortSignal));
  expect(createProject).not.toHaveBeenCalled();
  expect(updateProject).not.toHaveBeenCalled();
});
