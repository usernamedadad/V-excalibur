import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/excalidraw/stream/route";
import { readSse } from "@/lib/excalidraw/native/sse";

afterEach(() => vi.unstubAllGlobals());

it("normalizes hidden closed outlines through the formal streaming route without hiding labels", async () => {
  const root = process.env.NATIVE_OUTLINE_FIXTURE_ROOT;
  const names = root ? ["seed-baseline-1", "curiosity-baseline-1"] : ["controlled"];
  const fixtures = [];
  for (const name of names) {
    let background: Record<string, unknown> = { id: "background", type: "rectangle", x: -100, y: -100,
      width: 1100, height: 650, backgroundColor: "#fff9db", fillStyle: "solid", strokeStyle: "none", opacity: 30 };
    let availableLibraryItems = [];
    if (root) {
      const raw = readFileSync(`${root}/${name}-raw.txt`, "utf8");
      const start = raw.indexOf('"elements":[') + '"elements":['.length;
      background = JSON.parse(raw.slice(start, raw.lastIndexOf("}") + 1));
      expect(background).toMatchObject({ type: "rectangle", strokeStyle: "none" });
      const input = JSON.parse(readFileSync(`${root}/${name.replace(/-baseline-1$/, "")}-input.json`, "utf8"));
      availableLibraryItems = input.availableLibraryItems;
    }
    const sourceScene = { action: "create", note: "受控样式回归，不是质量样本", title: "无边框样式兼容", elements: [background,
      { id: "card", type: "rectangle", x: 40, y: 80, width: 180, height: 90, backgroundColor: "#a5d8ff", fillStyle: "solid",
        strokeStyle: "none", strokeColor: "#1971c2", label: { text: "保留原文字颜色", fontSize: 18 } },
      { id: "oval", type: "ellipse", x: 300, y: 80, width: 180, height: 100, backgroundColor: "#b2f2bb", fillStyle: "hachure",
        strokeStyle: "none", label: { text: "保留独立文字颜色", fontSize: 18, strokeColor: "#862e9c" } },
      { id: "diamond", type: "diamond", x: 560, y: 80, width: 200, height: 150, backgroundColor: "#ffec99", fillStyle: "cross-hatch",
        strokeStyle: "none", label: { text: "默认文字", fontSize: 18 } },
      { id: "edge", type: "arrow", x: 220, y: 125, points: [[0, 0], [80, 0]], start: { id: "card" }, end: { id: "oval" }, endArrowhead: "arrow" },
      { id: "caption", type: "text", x: 40, y: 300, text: "受控回归：保留填充、文字和关系，不新增模型调用", fontSize: 20 },
    ] };
    const fakeFetch = vi.fn(async () => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(sourceScene) }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`,
      { headers: { "content-type": "text/event-stream" } }));
    vi.stubGlobal("fetch", fakeFetch);
    const origin = "http://127.0.0.1:3318";
    const response = await POST(new Request(`${origin}/api/excalidraw/stream`, { method: "POST", headers: { origin,
      "x-autoflow-model": encodeURIComponent(JSON.stringify({ apiKey: "fake-test-key", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", modelId: "qwen3.8-max" })) },
    body: JSON.stringify({ projectId: `fixture-${name}`, runId: name, mode: "generate", baseRevision: "", prompt: "受控样式回归",
      reasoningEffort: "none", availableLibraryItems }) }));
    expect(response.ok).toBe(true);
    const events = [];
    for await (const data of readSse(response.body!)) events.push(JSON.parse(data));
    expect(events.at(-1)?.type).toBe("complete");
    const elements = events.flatMap(event => event.type === "record" && event.record.type === "upsert" ? event.record.elements : []);
    expect(elements[0]).toEqual({ ...background, strokeStyle: "solid", strokeColor: "transparent" });
    expect(elements.find(element => element.id === "card").label.strokeColor).toBe("#1971c2");
    expect(elements.find(element => element.id === "oval").label.strokeColor).toBe("#862e9c");
    expect(elements.find(element => element.id === "diamond").label.strokeColor).toBe("#1e1e1e");
    expect(elements.find(element => element.id === "edge")).toEqual(sourceScene.elements[4]);
    expect(fakeFetch).toHaveBeenCalledTimes(1);
    fixtures.push({ name, originalBackground: background, sourceScene, events,
      candidateCount: availableLibraryItems.length,
      candidateHash: createHash("sha256").update(JSON.stringify(availableLibraryItems)).digest("hex") });
  }
  if (root) writeFileSync(`${root}/outline-style-fixtures.json`, JSON.stringify({ modelCalls: 0, fixtures }, null, 2));
});
