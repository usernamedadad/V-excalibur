import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { callLLMStream } from "./aiService";
import { createChatResponseStream } from "./chatResponseStream";

async function withUpstream(
  respond: (response: ServerResponse) => void,
  run: (baseUrl: string) => Promise<void>,
) {
  const server = createServer((request, response) => {
    request.resume();
    response.setHeader("Content-Type", "text/event-stream");
    respond(response);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}/v1`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const makeConfig = (baseUrl: string) => ({ apiKey: "local-test-only", baseUrl, modelId: "stub", maxTokens: 100 });

describe("local HTTP streaming transport (no model calls)", () => {
  it('never replays ambiguous socket resets before headers or after content started',async()=>{
    let requests=0;
    await withUpstream(response=>{
      requests++;response.req.socket.destroy();
    },async baseUrl=>{
      await expect(callLLMStream([],makeConfig(baseUrl),{timeoutMs:3000})).rejects.toThrow();
    });
    expect(requests).toBe(1);requests=0;
    await withUpstream(response=>{
      requests++;response.flushHeaders();response.write('data: partial\n\n');
      setTimeout(()=>response.req.socket.destroy(),30);
    },async baseUrl=>{
      const reader=(await callLLMStream([],makeConfig(baseUrl),{timeoutMs:3000})).getReader();
      expect(new TextDecoder().decode((await reader.read()).value)).toBe('data: partial\n\n');
      await expect(reader.read()).rejects.toThrow();
    });
    expect(requests).toBe(1);
  });
  it("relays exact real-fetch SSE bytes and finishes on EOF", async () => {
    await withUpstream((response) => response.end('data: {"text":"图"}\n\n'), async (baseUrl) => {
      const stream = createChatResponseStream(
        (signal) => callLLMStream([], makeConfig(baseUrl), { signal }), new AbortController().signal,
      );
      expect(await new Response(stream).text()).toBe('data: {"text":"图"}\n\ndata: [DONE]\n\n');
    });
  });

  it.each(["request", "consumer"])("really disconnects the upstream socket on %s cancellation", async (mode) => {
    let closed!: () => void;
    const disconnected = new Promise<void>((resolve) => { closed = resolve; });
    await withUpstream((response) => {
      response.once("close", closed);
      response.write("data: partial\n\n");
    }, async (baseUrl) => {
      const request = new AbortController();
      const stream = createChatResponseStream(
        (signal) => callLLMStream([], makeConfig(baseUrl), { signal }), request.signal,
      );
      const reader = stream.getReader();
      expect(new TextDecoder().decode((await reader.read()).value)).toBe("data: partial\n\n");
      if (mode === "consumer") {
        await reader.cancel("browser stopped");
      } else {
        request.abort();
        expect(new TextDecoder().decode((await reader.read()).value)).toContain('"error"');
        while (!(await reader.read()).done) { /* Drain the existing terminal SSE frame. */ }
      }
      await disconnected;
      reader.releaseLock();
    });
  });
});
