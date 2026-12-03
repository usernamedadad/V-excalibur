import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { dnsLookup } = vi.hoisted(() => ({
  dnsLookup: vi.fn<() => Promise<{ address: string; family: number }[]>>()
    .mockResolvedValue([{ address: "93.184.216.34", family: 4 }]),
}));

vi.mock("@/lib/server/rateLimit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true })), getRequestIp: () => "127.0.0.1",
}));
vi.mock("node:dns/promises", () => ({ lookup: dnsLookup }));

import { checkRateLimit } from "@/lib/server/rateLimit";
import { POST } from "./route";

const request = (signal?: AbortSignal, url = "https://example.com/notes") => new Request("http://localhost/api/context", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }), signal,
});
const bytes = (text: string) => new TextEncoder().encode(text);

beforeEach(() => {
  vi.useFakeTimers();
  dnsLookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("context request boundaries", () => {
  it("retains Markdown content, filename and the existing success shape", async () => {
    const form = new FormData();
    form.append("file", new File(["# Notes\n\nArchitecture"], "notes.md", { type: "text/markdown" }));
    const response = await POST(new Request("http://localhost/api/context", { method: "POST", body: form }));
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({ type: "file", name: "notes.md", content: "# Notes\n\nArchitecture" });
  });

  it("extracts page text without scripts or styles", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<style>noise</style><h1>A &amp; B</h1><script>noise</script><p>Notes</p>")));
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({ type: "link", name: "example.com", url: "https://example.com/notes", content: "A & B Notes" });
  });

  it("does not return a successful source after the user cancels during body reading", async () => {
    const external = new AbortController();
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ start(value) { controller = value; }, cancel });
    const fetchMock = vi.fn().mockResolvedValue(new Response(body));
    vi.stubGlobal("fetch", fetchMock);
    const pending = POST(request(external.signal));
    await vi.advanceTimersByTimeAsync(0);
    external.abort();
    // A transport may race with abort; a late successful body must still not become context.
    if (!cancel.mock.calls.length) { controller.enqueue(bytes("<p>late</p>")); controller.close(); }
    const response = await pending;
    expect(response.status).toBe(499);
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    expect(body.locked).toBe(false);
  });

  it("rejects an oversized chunked page and cancels without draining the rest", async () => {
    const cancel = vi.fn();
    const pull = vi.fn((controller: ReadableStreamDefaultController<Uint8Array>) => {
      controller.enqueue(new Uint8Array(2 * 1024 * 1024 + 1).fill(65));
    });
    const body = new ReadableStream<Uint8Array>({ pull, cancel }, { highWaterMark: 0 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body)));
    const response = await POST(request());
    expect(response.status).toBe(400);
    expect((await response.json()).message).toContain("过大");
    expect(body.locked).toBe(false);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(pull).toHaveBeenCalledTimes(1);
  });

  it("releases a redirect response body before fetching its destination", async () => {
    const cancel = vi.fn();
    const redirectBody = new ReadableStream<Uint8Array>({ cancel });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(redirectBody, { status: 302, headers: { location: "/final" } }))
      .mockResolvedValueOnce(new Response("<p>final</p>"));
    vi.stubGlobal("fetch", fetchMock);
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects malformed JSON as input error rather than server failure", async () => {
    const response = await POST(new Request("http://localhost/api/context", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{bad",
    }));
    expect(response.status).toBe(400);
  });

  it("rejects a declared oversized multipart before parsing it", async () => {
    const input = new Request("http://localhost/api/context", {
      method: "POST", headers: { "Content-Type": "multipart/form-data; boundary=x", "Content-Length": String(20 * 1024 * 1024) }, body: "bad",
    });
    const formData = vi.spyOn(input, "formData");
    const response = await POST(input);
    expect(response.status).toBe(413);
    expect(formData).not.toHaveBeenCalled();
  });

  it("bounds chunked multipart upload before parsing", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      pull(controller) { controller.enqueue(new Uint8Array(5 * 1024 * 1024 + 64 * 1024 + 1)); }, cancel,
    }, { highWaterMark: 0 });
    const input = new Request("http://localhost/api/context", {
      method: "POST", headers: { "Content-Type": "multipart/form-data; boundary=x" }, body, duplex: "half",
    } as RequestInit);
    const response = await POST(input);
    expect(response.status).toBe(413);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
  });

  it("cancels a stalled multipart upload at its 60s deadline", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    const input = new Request("http://localhost/api/context", {
      method: "POST", headers: { "Content-Type": "multipart/form-data; boundary=x" }, body, duplex: "half",
    } as RequestInit);
    const pending = POST(input);
    await vi.advanceTimersByTimeAsync(60_000);
    const response = await pending;
    expect(response.status).toBe(504);
    expect((await response.json()).message).toContain("上传超时");
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("bounds DNS waiting and does not fetch after a late resolution", async () => {
    let resolve!: (value: { address: string; family: number }[]) => void;
    dnsLookup.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const pending = POST(request());
    await vi.advanceTimersByTimeAsync(15_000);
    const response = await pending;
    expect(response.status).toBe(504);
    expect((await response.json()).message).toContain("网页读取超时");
    resolve([{ address: "93.184.216.34", family: 4 }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not reset the 15s deadline across redirects and body reading", async () => {
    const cancel = vi.fn();
    const stalled = new ReadableStream<Uint8Array>({ cancel });
    const fetchMock = vi.fn().mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10_000));
      return new Response(null, { status: 302, headers: { location: "/final" } });
    }).mockResolvedValueOnce(new Response(stalled));
    vi.stubGlobal("fetch", fetchMock);
    const pending = POST(request());
    await vi.advanceTimersByTimeAsync(14_999);
    expect(cancel).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect((await pending).status).toBe(504);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(stalled.locked).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels a declared oversized page response before reading it", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, {
      headers: { "Content-Length": String(3 * 1024 * 1024) },
    })));
    expect((await POST(request())).status).toBe(400);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("preserves redirect destination private-network checks", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, {
      status: 302, headers: { location: "http://127.0.0.1/private" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await POST(request())).status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects resolved private addresses without fetching", async () => {
    dnsLookup.mockResolvedValueOnce([{ address: "10.0.0.1", family: 4 }]);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect((await POST(request())).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps network errors readable without returning internal exception details", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("internal transport detail")));
    const response = await POST(request());
    expect(response.status).toBe(502);
    expect((await response.json()).message).not.toContain("internal transport detail");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not start transport for a pre-cancelled input", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect((await POST(request(AbortSignal.abort()))).status).toBe(499);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("preserves same-origin and rate limits", async () => {
    const cross = new Request("http://localhost/api/context", { method:"POST", headers:{origin:"https://other.example"} });
    expect((await POST(cross)).status).toBe(403);
    vi.mocked(checkRateLimit).mockReturnValueOnce({ allowed: false, retryAfter: 0 });
    expect((await POST(request())).status).toBe(429);
  });
});
