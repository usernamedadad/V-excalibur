import { afterEach, expect, it, vi } from "vitest";
import { AttachmentRequestError, attachmentJson, createAttachmentRun, imageData, awaitAttachmentWork } from "./run";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("preserves server error messages and status", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 422, json: async () => ({ success: false,
    message: "budget exceeded", failure: { code: "path_budget", limit: 64, observed: 65, unit: "paths" } }) }));
  const rejected = attachmentJson("/api/context", {}, new AbortController().signal);
  await expect(rejected).rejects.toBeInstanceOf(AttachmentRequestError);
  await expect(rejected).rejects.toMatchObject({ message: "budget exceeded", status: 422 });
});

it("rejects late response bodies even if transport ignores cancellation", async () => {
  let release!: (value: unknown) => void;
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: () => new Promise(resolve => { release = resolve; }) }));
  const run = createAttachmentRun();
  const result = attachmentJson("/api/context", { method: "POST" }, run.signal);
  const rejected = expect(result).rejects.toThrow();
  await Promise.resolve();
  run.cancel(); release({ success: true, data: { content: "late" } });
  await rejected;
  run.dispose();
});
it("keeps the deadline active through body reading and clears resources", async () => {
  vi.useFakeTimers();
  const run = createAttachmentRun(100);
  vi.advanceTimersByTime(100);
  expect(run.signal.aborted).toBe(true);
  expect(run.timedOut).toBe(true);
  expect(() => run.check()).toThrow();
  run.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
it("does not send after cancellation or swallow structured failures", async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ success: false, message: "budget exceeded" }) });
  vi.stubGlobal("fetch", fetch);
  const run = createAttachmentRun(); run.cancel();
  await expect(attachmentJson("/api/context", {}, run.signal)).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
  await expect(attachmentJson("/api/context", {}, new AbortController().signal)).rejects.toThrow("budget exceeded");
  run.dispose();
});
it("cancels local image reading and releases its abort listener", async () => {
  const abort = vi.fn();
  vi.stubGlobal("FileReader", class { abort = abort; readAsDataURL = vi.fn(); });
  const controller = new AbortController();
  const result = imageData(new File(["image"], "image.png"), controller.signal);
  const rejected = expect(result).rejects.toThrow();
  controller.abort(); await rejected;
  expect(abort).toHaveBeenCalledOnce();
});

it("leaves a stuck snapshot/queue wait immediately on cancel and disposes its listener", async () => {
  const controller = new AbortController();
  const remove = vi.spyOn(controller.signal, "removeEventListener");
  let release!: (value: string) => void;
  const work = () => new Promise<string>(resolve => { release = resolve; });
  const result = awaitAttachmentWork(work, controller.signal);
  const rejected = expect(result).rejects.toThrow();
  controller.abort(); await rejected;
  expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
  release("late");
});
it("never starts aborted work and disposes completed snapshot waits", async () => {
  const controller = new AbortController();
  const remove = vi.spyOn(controller.signal, "removeEventListener");
  expect(await awaitAttachmentWork(async () => "snapshot", controller.signal)).toBe("snapshot");
  expect(remove).toHaveBeenCalledOnce();
  controller.abort();
  const work = vi.fn();
  expect(() => awaitAttachmentWork(work, controller.signal)).toThrow();
  expect(work).not.toHaveBeenCalled();
});
