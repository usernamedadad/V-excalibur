import { afterEach, describe, expect, it, vi } from "vitest";
import { awaitWithSignal, readBoundedBody } from "./boundedBody";

afterEach(() => vi.restoreAllMocks());

describe("bounded ingestion resources", () => {
  it("counts bytes rather than characters and releases an oversized reader", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new TextEncoder().encode("中文")); }, cancel,
    });
    await expect(readBoundedBody(body, 5, new AbortController().signal)).rejects.toThrow("PAYLOAD_TOO_LARGE");
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
  });

  it("accepts the exact byte boundary and removes its listener at EOF", async () => {
    const external = new AbortController();
    const add = vi.spyOn(external.signal, "addEventListener");
    const remove = vi.spyOn(external.signal, "removeEventListener");
    const body = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new Uint8Array([1, 2, 3])); controller.close(); },
    });
    expect(await readBoundedBody(body, 3, external.signal)).toEqual(new Uint8Array([1, 2, 3]));
    expect(body.locked).toBe(false);
    expect(remove).toHaveBeenCalledWith("abort", add.mock.calls[0][1]);
  });

  it("removes a non-cancellable operation listener immediately on abort, even if it never settles", async () => {
    const external = new AbortController();
    const add = vi.spyOn(external.signal, "addEventListener");
    const remove = vi.spyOn(external.signal, "removeEventListener");
    const waiting = expect(awaitWithSignal(new Promise(() => {}), external.signal))
      .rejects.toMatchObject({ name: "AbortError" });
    external.abort();
    await waiting;
    expect(remove).toHaveBeenCalledWith("abort", add.mock.calls[0][1]);
  });

  it.each(["success", "error"])("removes a pending-operation listener on %s", async (outcome) => {
    const external = new AbortController();
    const add = vi.spyOn(external.signal, "addEventListener");
    const remove = vi.spyOn(external.signal, "removeEventListener");
    const pending = outcome === "success" ? Promise.resolve("done") : Promise.reject(new Error("failure"));
    const waiting = awaitWithSignal(pending, external.signal);
    if (outcome === "success") expect(await waiting).toBe("done");
    else await expect(waiting).rejects.toThrow("failure");
    expect(remove).toHaveBeenCalledWith("abort", add.mock.calls[0][1]);
  });
});
