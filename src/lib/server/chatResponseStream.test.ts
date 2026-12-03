import { describe, expect, it, vi } from "vitest";
import { createChatResponseStream } from "./chatResponseStream";

const encode = (text: string) => new TextEncoder().encode(text);

describe("chat SSE relay", () => {
  it("preserves upstream bytes, appends the existing DONE frame, and unlocks at EOF", async () => {
    const external = new AbortController();
    const remove = vi.spyOn(external.signal, "removeEventListener");
    const body = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(encode("data: hello\n\n")); controller.close(); },
    });
    const result = createChatResponseStream(async () => body, external.signal);
    expect(await new Response(result).text()).toBe("data: hello\n\ndata: [DONE]\n\n");
    expect(body.locked).toBe(false);
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
  });

  it("keeps the existing SSE error shape and closes on upstream failure", async () => {
    const body = new ReadableStream<Uint8Array>({ start(controller) { controller.error(new Error("offline")); } });
    const result = createChatResponseStream(async () => body, new AbortController().signal);
    expect(await new Response(result).text()).toBe('data: {"error":"offline"}\n\ndata: [DONE]\n\n');
    expect(body.locked).toBe(false);
  });

  it("cancels an active upstream reader without enqueueing into a cancelled response", async () => {
    const external = new AbortController();
    let upstreamSignal!: AbortSignal;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    const result = createChatResponseStream(async (signal) => { upstreamSignal = signal; return body; }, external.signal);
    await Promise.resolve();
    await result.cancel("browser closed");
    await Promise.resolve();
    expect(upstreamSignal.aborted).toBe(true);
    expect(cancel).toHaveBeenCalledWith("browser closed");
    expect(body.locked).toBe(false);
  });

  it("aborts before headers and disposes a late-arriving body", async () => {
    let resolve!: (stream: ReadableStream<Uint8Array>) => void;
    let upstreamSignal!: AbortSignal;
    const remove = vi.spyOn(AbortSignal.prototype, "removeEventListener");
    const result = createChatResponseStream((signal) => {
      upstreamSignal = signal;
      return new Promise((value) => { resolve = value; });
    }, new AbortController().signal);
    await result.cancel();
    expect(upstreamSignal.aborted).toBe(true);
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    resolve(body);
    await vi.waitFor(() => expect(body.locked).toBe(false));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalled();
    remove.mockRestore();
  });

  it("forwards request cancellation to the transport", async () => {
    const external = new AbortController();
    let upstreamSignal!: AbortSignal;
    const result = createChatResponseStream((signal) => {
      upstreamSignal = signal;
      return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
    }, external.signal);
    external.abort();
    const text = await new Response(result).text();
    expect(upstreamSignal.aborted).toBe(true);
    expect(text).toContain('"error"');
    expect(text).toContain("data: [DONE]");
  });
});
