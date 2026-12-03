import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/excalidraw/stream/route";
import { readSse } from "@/lib/excalidraw/native/sse";

const source = JSON.parse(readFileSync("src/test/fixtures/expression-fixtures.json", "utf8")) as {
  fixtures: Array<{ id: string; scene: { elements: unknown[] } }>;
};
const fixtures: Record<string, unknown>[] = [];
afterEach(() => vi.unstubAllGlobals());
it.each(source.fixtures)("passes native $id without changing geometry or text, with no model calls", async fixture => {
  const fetch = vi.fn(async () => new Response(`data: ${JSON.stringify({ choices: [{
    delta: { content: JSON.stringify(fixture.scene) }, finish_reason: "stop",
  }] })}\n\ndata: [DONE]\n\n`));
  vi.stubGlobal("fetch", fetch);
  const response = await POST(new Request("http://127.0.0.1:3318/api/excalidraw/stream", { method: "POST",
    headers: { "content-type": "application/json", "x-autoflow-model": encodeURIComponent(JSON.stringify({
      apiKey: "zero-call-fixture", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", modelId: "qwen3.8-max",
    })) }, body: JSON.stringify({ projectId: "expression", runId: fixture.id, mode: "generate", prompt: "受控能力核对",
      reasoningEffort: "none", baseRevision: "", availableLibraryItems: [] }) }));
  expect(response.status).toBe(200);
  const events: any[] = [];
  for await (const data of readSse(response.body!)) events.push(JSON.parse(data));
  expect(events.at(-1).type).toBe("complete");
  expect(events.flatMap(event => event.type === "record" && event.record.type === "upsert" ? event.record.elements : []))
    .toEqual(fixture.scene.elements);
  expect(fetch).toHaveBeenCalledTimes(1);
  fixtures.push({ ...fixture, events });
  if (process.env.WRITE_NATIVE_EXPRESSION_AUDIT === "1") {
    const root = "output/research/native-expression-audit-2026-10-19";
    mkdirSync(root, { recursive: true });
    writeFileSync(`${root}/route-fixtures.json`, JSON.stringify({ realModelCalls: 0, fixtures }, null, 2));
  }
});
