import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/excalidraw/stream/route";
import { readSse } from "@/lib/excalidraw/native/sse";
import { sceneEditSignature } from "@/lib/diagram/planning/draftScene";
import { nativeLibraryContext } from "./nativeLibraryContext";

const root = process.env.NATIVE_CONTEXT_ADOPTION_ROOT;
const candidates = root ? JSON.parse(readFileSync(`${root}/release-system-input.json`, "utf8")).availableLibraryItems : [
  { libraryItemId: "exact", name: '名字"与\n换行', width: 1.4016848141091032, height: 99.123456789 },
  { libraryItemId: "empty", name: "Empty", width: 80, height: 100, aliases: [] },
  { libraryItemId: "alias", name: "Name", width: 100, height: 90, aliases: ["别名"] },
];
const origin = "http://127.0.0.1:3318";
const header = encodeURIComponent(JSON.stringify({ apiKey: "fake-test-key",
  baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", modelId: "qwen3.8-max" }));
function request(body: Record<string, unknown>) {
  return new Request(`${origin}/api/excalidraw/stream`, { method: "POST", headers: { origin, "x-autoflow-model": header },
    body: JSON.stringify({ projectId: "adoption", runId: "fixture", mode: "generate", baseRevision: "", prompt: "受控回归",
      reasoningEffort: "none", availableLibraryItems: candidates, ...body }) });
}
async function run(scene: unknown, body: Record<string, unknown> = {}, calls = 1) {
  let user: any;
  const fakeFetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const payload = JSON.parse(String(init?.body));
    user = JSON.parse(payload.messages[1].content);
    expect(payload.enable_thinking).toBe(false);
    expect(payload.reasoning_effort).toBeUndefined();
    return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(scene) }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
  });
  vi.stubGlobal("fetch", fakeFetch);
  const response = await POST(request(body));
  expect(response.ok).toBe(true);
  const events: any[] = [];
  for await (const data of readSse(response.body!)) events.push(JSON.parse(data));
  expect(fakeFetch).toHaveBeenCalledTimes(calls);
  return { user, events };
}
afterEach(() => vi.unstubAllGlobals());

it("passes the exact lossless table to the provider while retaining request meaning", async () => {
  const prompt=`受控回归 ${candidates.map((item:{name:string})=>item.name).join('、')}`;
  const { user, events } = await run({ action: "create", note: "受控", title: "图", elements: [
    { id: "t", type: "text", x: 0, y: 0, text: "首稿" },
  ] },{prompt});
  expect(events.at(-1)?.type).toBe("complete");
  expect(user).toMatchObject({ mode: "generate", request:prompt, selectedIds: [],libraryItemsAvailable:candidates.length });
  expect(user.availableLibraryItems).toEqual({
    columns: ['libraryItemId', 'name', 'width', 'height', 'aliases'],
    rows: candidates.map((item: {libraryItemId: string; name: string; width: number; height: number; aliases?: string[]}) =>
      [item.libraryItemId, item.name, item.width, item.height, item.aliases ?? null]),
  });
});

it("keeps legacy edit candidates as an object array and preserves the current scene", async () => {
  const elements = [{ id: "t", type: "text", x: 0, y: 0, text: "原文" }];
  const { user, events } = await run({ action: "edit", note: "受控", title: "图", elements: [{ ...elements[0], text: "改后" }] },
    { mode: "edit", elements, selectedIds: ["t"], baseRevision: sceneEditSignature(elements) });
  expect(events.at(-1)?.type).toBe("complete");
  expect(user.availableLibraryItems).toEqual(candidates);
  expect(user.libraryItemsAvailable).toBe(candidates.length);
  expect(user.currentScene).toEqual(elements);
});
it('passes appearance as candidate data through the formal route without losing fields', async () => {
  const withAppearance = [{ ...candidates[0], appearance: '云朵标记的文件纸张，包含 Cloud 字样', visualStyle: 'outline; includes text; preserve original artwork' }];
  const { user, events } = await run({ action: 'create', note: '受控', title: '图', elements: [
    { id: 't', type: 'text', x: 0, y: 0, text: '首稿' },
  ] }, { availableLibraryItems: withAppearance,prompt:`画${withAppearance[0].name}` });
  expect(events.at(-1)?.type).toBe('complete');
  expect(user.availableLibraryItems).toEqual({
    columns: ['libraryItemId', 'name', 'width', 'height', 'appearance', 'visualStyle'],
    rows: [[withAppearance[0].libraryItemId, withAppearance[0].name, withAppearance[0].width, withAppearance[0].height,
      withAppearance[0].appearance, withAppearance[0].visualStyle]],
  });
});

it("requests repair for invented material IDs once and downgrades them to native rectangles on the final attempt", async () => {
  const { events } = await run({ action: "create", note: "受控", title: "图", elements: [
    { id: "invented", type: "library", libraryItemId: "not-a-formal-candidate", x: 0, y: 0, width: 100, height: 100 },
  ] }, {}, 2);
  expect(events.some(event => event.type === "generation-reset")).toBe(true);
  expect(events.at(-1)?.type).toBe("complete");
  const finalElements = events.slice(events.findIndex(e => e.type === "generation-reset"))
    .filter(e => e.type === "record" && e.record.type === "upsert").flatMap(e => e.record.elements);
  expect(finalElements).toContainEqual(expect.objectContaining({ id: "invented", type: "rectangle" }));
});

it("does not change the HTTP candidate-array contract", async () => {
  const fakeFetch = vi.fn(); vi.stubGlobal("fetch", fakeFetch);
  expect((await POST(request({ availableLibraryItems: nativeLibraryContext(candidates) }))).status).toBe(400);
  expect(fakeFetch).not.toHaveBeenCalled();
});

it("accepts display typography through the formal route without changing its size or position", async () => {
  let glyph = { id: "q-mark-2", type: "text", x: 500, y: 120, text: "?", fontSize: 100,
    fontFamily: 5, strokeColor: "#ced4da", opacity: 50, angle: -0.15 };
  if (root) {
    const raw = readFileSync(`${root}/uncertainty-baseline-1-raw.txt`, "utf8");
    glyph = JSON.parse(raw.match(/\{"id":"q-mark-2"[^}]*\}/)![0]);
  }
  const scene = { action: "create", note: "零调用字号回归，不是补生的质量样本", title: "大字号原生回归", elements: [glyph,
    { id: "heading", type: "text", x: 40, y: 20, text: "原生字号：100 / 160 / 512", fontSize: 36 },
    { id: "display", type: "text", x: 40, y: 280, text: "EX", fontSize: 512, strokeColor: "#1971c2" },
    { id: "label-box", type: "rectangle", x: 750, y: 400, width: 550, height: 300,
      label: { text: "大字", fontSize: 160 }, backgroundColor: "#e6fcf5", fillStyle: "solid" },
  ] };
  const fixtures = [];
  const { events } = await run(scene);
  expect(events.at(-1)?.type).toBe("complete");
  const output = events.flatMap(event => event.type === "record" && event.record.type === "upsert" ? event.record.elements : []);
  expect(output).toEqual(scene.elements);
  fixtures.push({ name: "display-font", sourceScene: scene, events });
  if (root) {
    const historical = JSON.parse(readFileSync(`${root}/release-system-candidate-1-raw.txt`, "utf8"));
    const replay = await run(historical);
    expect(replay.events.at(-1)?.type).toBe("complete");
    fixtures.push({ name: "release-replay", sourceScene: historical, events: replay.events });
    writeFileSync(`${root}/adoption-route-fixtures.json`, JSON.stringify({ modelCalls: 0,
      candidateCount: candidates.length,
      candidateHash: createHash("sha256").update(JSON.stringify(candidates)).digest("hex"), fixtures }, null, 2));
  }
});

it('keeps nested responsibilities, local interactions and an independent note as editable scene content', async () => {
  const scene = { action: 'create', note: '主体与说明分开，不补造旁注连线', title: '资料处理', elements: [
    { id: 'title-marker', type: 'rectangle', x: 30, y: 12, width: 280, height: 36,
      strokeColor: 'transparent', backgroundColor: '#d3f9d8', groupIds: ['heading'] },
    { id: 'title', type: 'text', x: 40, y: 0, text: '资料处理', fontSize: 40, groupIds: ['heading'] },
    { id: 'entry', type: 'rectangle', x: 0, y: 100, width: 800, height: 300, children: ['sources', 'shared'] },
    { id: 'sources', type: 'rectangle', x: 20, y: 150, width: 760, height: 100, children: ['a', 'b'] },
    { id: 'a', type: 'rectangle', x: 70, y: 170, width: 240, height: 60, label: { text: '来源甲' } },
    { id: 'b', type: 'rectangle', x: 470, y: 170, width: 240, height: 60, label: { text: '来源乙' } },
    { id: 'shared', type: 'rectangle', x: 20, y: 280, width: 760, height: 70, label: { text: '统一接收' } },
    { id: 'processing', type: 'rectangle', x: 0, y: 460, width: 800, height: 180, children: ['worker'] },
    { id: 'worker', type: 'rectangle', x: 100, y: 500, width: 600, height: 80, label: { text: '内容整理' } },
    { id: 'archive', type: 'rectangle', x: 0, y: 700, width: 800, height: 180, children: ['store'] },
    { id: 'store', type: 'rectangle', x: 100, y: 740, width: 600, height: 80, label: { text: '归档' } },
    { id: 'aside', type: 'rectangle', x: 860, y: 100, width: 240, height: 260, children: ['aside-title', 'aside-body'] },
    { id: 'aside-title', type: 'text', x: 880, y: 130, text: '接收范围', fontSize: 24 },
    { id: 'aside-body', type: 'text', x: 880, y: 180, text: '两种来源统一接收', fontSize: 18 },
    ...['a', 'b'].map(id => ({ id: `receive-${id}`, type: 'arrow', x: 0, y: 0,
      connection: { start: { id, side: 'bottom' }, end: { id: 'shared', side: 'top' } } })),
    { id: 'next', type: 'arrow', x: 0, y: 0,
      connection: { start: { id: 'shared', side: 'bottom' }, end: { id: 'worker', side: 'top' } } },
  ] };
  const { events } = await run(scene, { prompt: '说明资料接收、整理与归档' });
  expect(events.at(-1)?.type).toBe('complete');
  expect(events.some(event => event.type === 'generation-reset')).toBe(false);
  const output = new Map(events.flatMap(event => event.type === 'record' && event.record.type === 'upsert'
    ? event.record.elements : []).map(element => [element.id, element]));
  for (const element of scene.elements.filter(element => element.type !== 'arrow')) expect(output.get(element.id)).toEqual(element);
  for (const id of ['receive-a', 'receive-b']) expect(output.get(id)).toMatchObject(scene.elements.find(element => element.id === id)!);
  expect([...output.values()].filter(element => element.type === 'arrow')).toHaveLength(3);
});
