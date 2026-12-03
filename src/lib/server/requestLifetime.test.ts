import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callLLMStream, callLLMText } from "./aiService";
import { waitForRetry } from "./requestLifetime";
import type { LLMRuntimeConfig } from "./requestModelConfig";

const config: LLMRuntimeConfig = {
  apiKey: "test-only", baseUrl: "https://api.example.com/v1", modelId: "model", maxTokens: 4096,
};
const encode = (text: string) => new TextEncoder().encode(text);

function upstream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({ start(value) { controller = value; }, cancel });
  const fetchMock = vi.fn().mockResolvedValue(new Response(body));
  vi.stubGlobal("fetch", fetchMock);
  return { body, controller, cancel, fetchMock };
}

function observe(signal: AbortSignal) {
  return { add: vi.spyOn(signal, "addEventListener"), remove: vi.spyOn(signal, "removeEventListener") };
}

function expectReleased(signal: AbortSignal, listeners: ReturnType<typeof observe>) {
  for (const [event, listener] of listeners.add.mock.calls) {
    expect(listeners.remove).toHaveBeenCalledWith(event, listener);
  }
  expect(vi.getTimerCount()).toBe(0);
  expect(signal.aborted).toBe(false);
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("stream transport lifetime", () => {
  it("does not fetch when already aborted", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(callLLMStream([], config, { signal: AbortSignal.abort() }))
      .rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("preserves raw SSE bytes and releases resources only at EOF", async () => {
    const source = upstream();
    const external = new AbortController();
    const listeners = observe(external.signal);
    const stream = await callLLMStream([], config, { signal: external.signal });
    const reader = stream.getReader();
    const bytes = encode("data: {\"中文\":true}\r\n\r\ndata: [DONE]\n\n");
    source.controller.enqueue(bytes);
    expect((await reader.read()).value).toEqual(bytes);
    expect(vi.getTimerCount()).toBe(1);
    source.controller.close();
    expect((await reader.read()).done).toBe(true);
    expect(source.body.locked).toBe(false);
    expect(source.cancel).not.toHaveBeenCalled();
    expect(source.fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
    expectReleased(external.signal, listeners);
  });

  it("keeps external cancellation active after headers while reading a stalled body", async () => {
    const source = upstream();
    const external = new AbortController();
    const listeners = observe(external.signal);
    const reader = (await callLLMStream([], config, { signal: external.signal })).getReader();
    const pending = expect(reader.read()).rejects.toMatchObject({ name: "AbortError" });
    external.abort();
    await pending;
    await vi.advanceTimersByTimeAsync(0);
    expect(source.fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    expect(source.cancel).toHaveBeenCalledTimes(1);
    expect(source.body.locked).toBe(false);
    expect(listeners.remove).toHaveBeenCalledWith("abort", listeners.add.mock.calls[0][1]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("enforces the original 120s deadline across headers and all body chunks", async () => {
    const source = upstream();
    const external = new AbortController();
    const listeners = observe(external.signal);
    const reader = (await callLLMStream([], config, { signal: external.signal })).getReader();
    source.controller.enqueue(encode("partial"));
    await reader.read();
    const pending = expect(reader.read()).rejects.toMatchObject({ name: "TimeoutError" });
    await vi.advanceTimersByTimeAsync(119_999);
    expect(source.cancel).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(source.fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    expect(source.body.locked).toBe(false);
    expectReleased(external.signal, listeners);
  });

  it("cancels even if the returned stream was never read", async () => {
    const source = upstream();
    await callLLMStream([], config);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(source.cancel).toHaveBeenCalledTimes(1);
    expect(source.body.locked).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("aborts the transport and releases its reader on consumer cancellation", async () => {
    const source = upstream();
    const external = new AbortController();
    const listeners = observe(external.signal);
    const reader = (await callLLMStream([], config, { signal: external.signal })).getReader();
    const pending = reader.read();
    await reader.cancel("user stopped");
    expect((await pending).done).toBe(true);
    expect(source.cancel).toHaveBeenCalledWith("user stopped");
    expect(source.fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    expect(source.body.locked).toBe(false);
    expectReleased(external.signal, listeners);
  });

  it("preserves a body error and releases the transport", async () => {
    const source = upstream();
    const external = new AbortController();
    const listeners = observe(external.signal);
    const reader = (await callLLMStream([], config, { signal: external.signal })).getReader();
    const error = new Error("upstream disconnected");
    const pending = expect(reader.read()).rejects.toBe(error);
    source.controller.error(error);
    await pending;
    await vi.advanceTimersByTimeAsync(0);
    expect(source.body.locked).toBe(false);
    expect(source.fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    expectReleased(external.signal, listeners);
  });

  it.each(["fetch", "http"])("releases resources on %s failure before returning a stream", async (failure) => {
    const external = new AbortController();
    const listeners = observe(external.signal);
    const fetchMock = failure === "fetch"
      ? vi.fn().mockRejectedValue(new Error("network down"))
      : vi.fn().mockResolvedValue(new Response("unavailable", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(callLLMStream([], config, { signal: external.signal })).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    expectReleased(external.signal, listeners);
  });
});

describe("Anthropic stream normalization", () => {
  const anthropic = { ...config, baseUrl: "https://api.anthropic.com" };
  it("preserves text deltas with split UTF8 and split CRLF frames", async () => {
    const source = upstream();
    const stream = await callLLMStream([], anthropic);
    const frame = encode('event: content_block_delta\r\ndata: {"delta":{"type":"text_delta","text":"图"}}\r\n\r\n');
    for (const byte of frame) source.controller.enqueue(new Uint8Array([byte]));
    source.controller.close();
    expect(await new Response(stream).text()).toBe('data: {"choices":[{"delta":{"content":"图"}}]}\n\n');
    expect(source.body.locked).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels raw upstream when a malformed delta fails parsing", async () => {
    const source = upstream();
    const stream = await callLLMStream([], anthropic);
    source.controller.enqueue(encode("event: content_block_delta\ndata: invalid-json\n\n"));
    await expect(new Response(stream).text()).rejects.toBeInstanceOf(SyntaxError);
    await vi.advanceTimersByTimeAsync(0);
    expect(source.cancel).toHaveBeenCalledTimes(1);
    expect(source.body.locked).toBe(false);
    expect(source.fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("propagates consumer cancellation through the adapter", async () => {
    const source = upstream();
    const stream = await callLLMStream([], anthropic);
    await stream.cancel("stop");
    await vi.advanceTimersByTimeAsync(0);
    expect(source.cancel).toHaveBeenCalledWith("stop");
    expect(source.body.locked).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("propagates the body deadline through the adapter", async () => {
    const source = upstream();
    const stream = await callLLMStream([], anthropic);
    const pending = expect(new Response(stream).text()).rejects.toMatchObject({ name: "TimeoutError" });
    await vi.advanceTimersByTimeAsync(120_000);
    await pending;
    expect(source.body.locked).toBe(false);
    expect(source.cancel).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("retry waiting", () => {
  it("cleans its listener after normal delay", async () => {
    const external = new AbortController();
    const listeners = observe(external.signal);
    const waiting = waitForRetry(1000, external.signal);
    await vi.advanceTimersByTimeAsync(1000);
    await waiting;
    expectReleased(external.signal, listeners);
  });

  it("rejects pre-cancelled waits without scheduling a timer", async () => {
    await expect(waitForRetry(1000, AbortSignal.abort())).rejects.toMatchObject({ name: "AbortError" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels and removes all attempt/wait listeners without another request", async () => {
    const external = new AbortController();
    const listeners = observe(external.signal);
    const fetchMock = vi.fn().mockResolvedValue(new Response("busy", { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = expect(callLLMText([], config, { signal: external.signal }))
      .rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(0);
    external.abort();
    await result;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (const [event, listener] of listeners.add.mock.calls) {
      expect(listeners.remove).toHaveBeenCalledWith(event, listener);
    }
    expect(vi.getTimerCount()).toBe(0);
  });
});
