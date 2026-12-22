import { afterEach, beforeEach, expect, it, vi } from "vitest";

const model = vi.hoisted(() => ({ config: {
  apiKey: "test-secret", baseUrl: "https://api.deepseek.com", modelId: "deepseek-v4-pro", maxTokens: 12000,
} }));
vi.mock("@/lib/server/requestModelConfig", () => ({ assertLocalRequest: () => {}, resolveLlmConfig: () => model.config }));
vi.mock("@/lib/server/aiService", () => ({ callLLMStream: vi.fn() }));
vi.mock('@/lib/server/nativeSceneReview', () => ({ reviewNativeScene: vi.fn() }));
vi.mock("@/lib/server/rateLimit", () => ({ checkRateLimit: () => ({ allowed: true }), getRequestIp: () => "local" }));

import { POST } from "./route";
import { callLLMStream } from "@/lib/server/aiService";
import { reviewNativeScene } from '@/lib/server/nativeSceneReview';
import { readSse } from "@/lib/excalidraw/native/sse";
import { sceneEditSignature } from "@/lib/diagram/planning/draftScene";
import { withNativeGenerationObservation, type NativeGenerationObservation } from "@/lib/server/nativeGenerationObservation";

const scene = JSON.stringify({ action: "create", note: "真实说明", title: "原生场景", removeIds: [], elements: [
  { id: "card", type: "rectangle", x: 20, y: 40, width: 200, height: 100 },
] });
it('rejects pictorial shortcuts before publishing them without discarding unrelated native subjects',async()=>{
  vi.stubEnv('NATIVE_CONTENT_REVIEW','');
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(JSON.stringify({action:'create',note:'露营提示',title:'露营',removeIds:[],elements:[
    {id:'kept',type:'rectangle',x:300,y:30,width:180,height:90},
    {id:'caption',type:'text',x:20,y:200,text:'🏕️ 营地选择',fontSize:24},
    {id:'late',type:'rectangle',x:600,y:30,width:180,height:90},
  ]}))).mockResolvedValueOnce(upstream(JSON.stringify({action:'edit',note:'原生图案',title:'露营',removeIds:[],elements:[
    {id:'caption',type:'text',x:20,y:200,text:'营地选择',fontSize:24},
    {id:'tent',type:'line',x:30,y:90,points:[[0,70],[50,0],[100,70],[0,70]],groupIds:['tent-art']},
  ]})));
  const output=await events(await POST(request()));
  expect(output.at(-1)?.type).toBe('complete');
  expect(callLLMStream).toHaveBeenCalledTimes(2);
  const correction=String(vi.mocked(callLLMStream).mock.calls[1][0].at(-1)?.content);
  expect(correction).toContain('caption');expect(correction).toContain('🏕');
  const resetAt=output.findIndex(event=>event.type==='generation-reset');
  const final=output.slice(resetAt).filter(e=>e.type==='record'&&e.record.type==='upsert').flatMap(e=>e.record.elements);
  expect(final.some(e=>e.id==='kept')).toBe(true);
  expect(final.some(e=>e.id==='late')).toBe(true);
  const beforeReset=output.slice(0,resetAt);
  expect(beforeReset.some(event=>event.type==='record'&&event.record.type==='upsert'&&event.record.elements.some((e:{id:string})=>e.id==='late'))).toBe(true);
  expect(final.findLast(e=>e.id==='caption').text).toBe('营地选择');
  expect(final.some(e=>e.id==='tent'&&e.type==='line')).toBe(true);
  expect(final.some(e=>String(e.text||e.label?.text||'').includes('🏕'))).toBe(false);
  expect(beforeReset.filter(e=>e.type==='record'&&e.record.type==='upsert').flatMap(e=>e.record.elements)
    .some(e=>String(e.text||e.label?.text||'').includes('🏕'))).toBe(false);
});
const request = (baseRevision = "", reasoningEffort: "default" | "none" | "on" | "low" = "none") => new Request("http://localhost/api/excalidraw/stream", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
    projectId: "p1", runId: "run1", prompt: "画图", mode: "generate", baseRevision, reasoningEffort,
  }),
});
function upstream(content: string, finish = "stop") {
  const frames = [ { choices: [{ delta: { reasoning_content: "hidden-not-to-record" } }] },
    ...Array.from(content).map(text => ({ choices: [{ delta: { content: text } }] })),
    { choices: [{ delta: {}, finish_reason: finish }], usage: {
      prompt_tokens: 100, completion_tokens: 12000, total_tokens: 12100,
      completion_tokens_details: { reasoning_tokens: 9000, untrusted_text: "not-to-audit" },
    } },
  ];
  return new Response(frames.map(frame => `data: ${JSON.stringify(frame)}\n\n`).join("") + "data: [DONE]\n\n").body!;
}
async function events(response: Response) {
  const result: Array<Record<string, any>> = [];
  for await (const frame of readSse(response.body!)) result.push(JSON.parse(frame));
  return result;
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(reviewNativeScene).mockResolvedValue({ ok: true, issues: [] });
  vi.stubEnv("LLM_MAX_TOKENS", "12000");
  vi.stubEnv("EXCALIDRAW_REASONING_EFFORT", "none");
  vi.stubEnv('NATIVE_CONTENT_REVIEW', '1');
});
afterEach(() => {vi.unstubAllEnvs();vi.useRealTimers();});

it('keeps the drawing response alive during a quiet upstream wait and clears the heartbeat on completion',async()=>{
  vi.useFakeTimers();
  let release!:(stream:ReadableStream<Uint8Array>)=>void;
  vi.mocked(callLLMStream).mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
  const reader=(await POST(request())).body!.getReader();
  const first=new TextDecoder().decode((await reader.read()).value);expect(first).toContain('started');
  await vi.advanceTimersByTimeAsync(15000);
  let waiting='';while(!waiting.includes(': waiting'))waiting+=new TextDecoder().decode((await reader.read()).value);
  release(upstream(scene));
  let body='';while(true){const next=await reader.read();if(next.done)break;body+=new TextDecoder().decode(next.value);}
  expect(body).toContain('"type":"complete"');expect(vi.getTimerCount()).toBe(0);
});

it('accepts a fenced, fully valid scene whose action is after elements without another model call',async()=>{
  const object=JSON.parse(scene),{action,...rest}=object;
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream('```json\n'+JSON.stringify({...rest,action})+'\n```'));
  const output=await events(await POST(request()));
  expect(output.at(-1)?.type).toBe('complete');expect(callLLMStream).toHaveBeenCalledOnce();
});
it('does not enable the experimental semantic reviewer or extra calls by default', async () => {
  vi.stubEnv('NATIVE_CONTENT_REVIEW', '');
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(scene));
  const output = await events(await POST(request()));
  expect(output.at(-1)?.type).toBe('complete');
  expect(reviewNativeScene).not.toHaveBeenCalled();
  expect(callLLMStream).toHaveBeenCalledTimes(1);
});
it.each([
  { label: 'default fallback', fields: {}, server: false, tensorflow: false },
  { label: 'named product', fields: { prompt: '绘制 TensorFlow 的产品介绍' }, server: false, tensorflow: true },
  { label: 'explicit stock ID', fields: { libraryItemIds: ['lib-it-20'] }, server: true, tensorflow: false },
  { label: 'explicit Chinese stock request', fields: { prompt: '使用素材库里的服务器图案' }, server: true, tensorflow: false },
  { label: 'empty client selection', fields: { availableLibraryItems: [] }, server: false, tensorflow: false },
  { label: 'client preference', fields: { availableLibraryItems: [
    { libraryItemId: 'lib-it-20', name: 'Server', width: 80, height: 80 },
  ] }, server: true, tensorflow: false },
  { label: 'existing stock instance', fields: { elements: [
    { id: 'old-server', type: 'rectangle', customData: { autoFlowLibrary: { libraryItemId: 'lib-it-20' } } },
  ] }, server: true, tensorflow: false },
])('preserves material availability for $label without adding a model step', async ({ fields, server, tensorflow }) => {
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(scene));
  const output = await events(await POST(new Request('http://localhost/api/excalidraw/stream', {
    method: 'POST', body: JSON.stringify({ projectId: 'p1', runId: 'materials', prompt: '画图',
      mode: 'generate', baseRevision: '', ...fields }),
  })));
  expect(output.at(-1)?.type).toBe('complete');
  expect(callLLMStream).toHaveBeenCalledTimes(1);
  const supplied = JSON.parse(String(vi.mocked(callLLMStream).mock.calls[0][0][1].content)).availableLibraryItems;
  const ids = Array.isArray(supplied) ? supplied.map(item => item.libraryItemId)
    : supplied.rows.map((row: unknown[]) => row[supplied.columns.indexOf('libraryItemId')]);
  expect(ids.includes('lib-it-20')).toBe(server);
  expect(ids.includes('lib-logos-25')).toBe(tensorflow);
});
it('ignores the retired architecture-plan flag and keeps the native API contract', async () => {
  vi.stubEnv('NATIVE_ARCHITECTURE_PLAN', '1');
  vi.mocked(callLLMStream).mockResolvedValue(upstream(scene));
  const output = await events(await POST(new Request('http://localhost/api/excalidraw/stream', {
    method: 'POST', body: JSON.stringify({ projectId: 'p1', runId: 'arch', mode: 'generate', baseRevision: '',
      prompt: '绘制架构概览图，包含接入层、业务层' }),
  })));
  expect(output.at(-1)?.type).toBe('complete');
  const elements = output.filter(event => event.type === 'record' && event.record.type === 'upsert')
    .flatMap(event => event.record.elements);
  expect(elements.some(element=>element.id.startsWith('ap:'))).toBe(false);
  expect(vi.mocked(callLLMStream).mock.calls[0][0][0].content).toContain('editable Excalidraw');
  expect(callLLMStream).toHaveBeenCalledTimes(1);
});
it('uses the same native drawing contract for unfamiliar layered diagrams by default', async () => {
  vi.stubEnv('NATIVE_ARCHITECTURE_PLAN', '');
  vi.mocked(callLLMStream).mockResolvedValue(upstream(scene));
  const output = await events(await POST(new Request('http://localhost/api/excalidraw/stream', {
    method: 'POST', body: JSON.stringify({ projectId: 'p1', runId: 'unknown', mode: 'generate', baseRevision: '',
      prompt: '城市应急救援分层架构图，无人机、救护车和搜救犬自行绘制，不使用任何图库图标' }),
  })));
  expect(output.at(-1)?.type).toBe('complete');
  expect(vi.mocked(callLLMStream).mock.calls[0][0][0].content).toContain('editable Excalidraw');
  expect(output.some(event => event.type === 'record' && event.record.elements?.some((element: { id: string }) => element.id.startsWith('ap:')))).toBe(false);
});
it.each(["stop", "length", "max_tokens", "content_filter"])("records %s before terminal validation without changing public events", async finish => {
  vi.mocked(callLLMStream).mockResolvedValue(upstream(finish === "stop" ? scene : "", finish));
  const observed: NativeGenerationObservation[] = [];
  const output = await withNativeGenerationObservation(event => observed.push(event), async () => events(await POST(request())));
  expect(observed.filter(event => event.type === "termination")).toEqual([{ type: "termination", at: expect.any(Number), finishReason: finish }]);
  expect(output.at(-1)?.type).toBe(finish === "stop" ? "complete" : "error");
  expect(output.some(event => event.type === "termination")).toBe(false);
  expect(JSON.stringify(observed)).not.toMatch(/hidden-not-to-record|not-to-audit|test-secret/);
});
it("forwards the configured limited reasoning effort without changing the drawing protocol", async () => {
  vi.mocked(callLLMStream).mockResolvedValue(upstream(scene));
  const output = await events(await POST(request("", "low")));
  expect(output.at(-1)?.type).toBe("complete");
  expect(vi.mocked(callLLMStream).mock.calls[0][2]).toMatchObject({ reasoningEffort: "low", responseFormat: { type: "json_object" } });
});
it("explains reasoning-only budget exhaustion without retrying or claiming unsupported thinking", async () => {
  vi.mocked(callLLMStream).mockResolvedValue(upstream("", "length"));
  const output = await events(await POST(request("", "default")));
  expect(output.at(-1)).toMatchObject({ type: "error", message: expect.stringContaining("思考阶段已达到服务端输出预算") });
  expect(output.some(event => event.type === "complete")).toBe(false);
  expect(callLLMStream).toHaveBeenCalledTimes(1);
});
it("accepts provider-default thinking for an arbitrary user-configured model", async () => {
  const original = model.config;
  model.config = { ...original, baseUrl: "https://custom.example/v1", modelId: "user-model" };
  vi.mocked(callLLMStream).mockResolvedValue(upstream(scene));
  try {
    expect((await events(await POST(request("", "default")))).at(-1)?.type).toBe("complete");
    expect(vi.mocked(callLLMStream).mock.calls[0][2]).toMatchObject({ reasoningEffort: "default", timeoutMs: 1800000 });
    vi.mocked(callLLMStream).mockClear();
    for (const effort of ['none', 'on', 'low'] as const) {
      vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(scene));
      expect((await events(await POST(request('', effort)))).at(-1)?.type).toBe('complete');
      expect(vi.mocked(callLLMStream).mock.lastCall?.[2]?.reasoningEffort).toBe(effort);
    }
    expect(callLLMStream).toHaveBeenCalledTimes(3);
  } finally { model.config = original; }
});
it("uses the shared native contract without appending a business-specific template", async () => {
  vi.mocked(callLLMStream).mockResolvedValue(upstream(scene));
  const response = await POST(new Request("http://localhost/api/excalidraw/stream", { method: "POST",
    body: JSON.stringify({ projectId: "p1", runId: "arch", mode: "generate", baseRevision: "",
      intentPrompt: "绘制微服务架构图，包含网关、注册中心、配置中心",
      prompt: "绘制微服务架构图，包含网关、注册中心、配置中心\n参考资料：其他流程图" }) }));
  expect((await events(response)).at(-1)?.type).toBe("complete");
  expect(vi.mocked(callLLMStream).mock.calls[0][0][0].content).toContain('Use ONE connector representation per arrow');
  expect(vi.mocked(callLLMStream).mock.calls[0][0][0].content).not.toContain('For this generic microservice request');
  expect(vi.mocked(callLLMStream).mock.calls[0][2]).toMatchObject({ reasoningEffort: "default", timeoutMs: 1800000 });
});
it('discards an invalid preview and permits only one structural correction', async () => {
  const bad = JSON.stringify({ action: 'create', note: '说明', title: '待修正', removeIds: [], elements: [
    { id: 'edge', type: 'arrow', x: 0, y: 0, points: [[0, 0], [20, 0]], end: { id: 'missing' } },
  ] });
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(bad)).mockResolvedValueOnce(upstream(scene));
  const output = await events(await POST(request()));
  const reset = output.findIndex(event => event.type === 'generation-reset');
  expect(reset).toBeGreaterThan(0);
  expect(output.filter(event => event.type === 'generation-reset')).toHaveLength(1);
  expect(output.at(-1)?.type).toBe('complete');
  expect(output.slice(reset + 1).some(event => event.record?.elements?.some((element: { id: string }) => element.id === 'edge'))).toBe(false);
  expect(callLLMStream).toHaveBeenCalledTimes(2);
  vi.mocked(callLLMStream).mockClear();
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(bad)).mockResolvedValueOnce(upstream(bad));
  const failed = await events(await POST(request()));
  expect(failed.at(-1)?.type).toBe('error');
  expect(callLLMStream).toHaveBeenCalledTimes(2);
});
it('does not retry provider errors as though they were scene-format failures', async () => {
  vi.mocked(callLLMStream).mockRejectedValueOnce(new Error('HTTP 503: unavailable'));
  const output = await events(await POST(request()));
  expect(output.at(-1)?.type).toBe('error');
  expect(output.some(event => event.type === 'generation-reset')).toBe(false);
  expect(callLLMStream).toHaveBeenCalledTimes(1);
});
it('withholds an unrenderable connection before preview and corrects it once', async () => {
  const bad = JSON.stringify({ action: 'create', note: '原生示意', title: '示意', elements: [
    { id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 100 },
    { id: 'b', type: 'line', x: 200, y: 0, points: [[0, 0], [100, 80]] },
    { id: 'edge', type: 'arrow', connection: { start: { id: 'a', side: 'right' }, end: { id: 'b', side: 'left' } } },
  ] });
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(bad)).mockResolvedValueOnce(upstream(scene));
  const output = await events(await POST(request()));
  expect(output.at(-1)?.type).toBe('complete');
  expect(output.filter(event => event.type === 'generation-reset')).toHaveLength(1);
  expect(output.some(event => event.record?.elements?.some((element: { id: string }) => element.id === 'edge'))).toBe(false);
  expect(callLLMStream).toHaveBeenCalledTimes(2);
});
it('repairs an explicit requirement failure once and does not publish an unreviewed finish', async () => {
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(scene)).mockResolvedValueOnce(upstream(scene));
  vi.mocked(reviewNativeScene).mockResolvedValueOnce({ ok: false, issues: [{ requirement: '画图', problem: '缺少主体' }] })
    .mockResolvedValueOnce({ ok: true, issues: [] });
  const output = await events(await POST(request()));
  const reset = output.findIndex(event => event.type === 'generation-reset');
  expect(output[reset]).toMatchObject({ reason: 'requirements', attempt: 1 });
  expect(output.slice(0, reset).some(event => event.record?.type === 'finish')).toBe(false);
  expect(output.at(-1)?.type).toBe('complete');
});
it("streams complete objects and completes only after final JSON validation, without recording hidden reasoning", async () => {
  vi.mocked(callLLMStream).mockResolvedValue(upstream(scene));
  const output = await events(await POST(request()));
  expect(output.filter(event => !["note-delta", "reasoning-delta", "source-delta", "title"].includes(event.type)).map(event => event.type)).toEqual(["started", "context", "first-token", "record", "record", "record", "validation-status", "record", "complete"]);
  expect(output.filter(event => event.type === 'source-delta').map(event => event.text).join('')).toBe(scene);
  expect(output.find(event => event.record?.type === "upsert")?.record).toMatchObject({ type: "upsert", elements: [{ id: "card" }] });
  expect(output.filter(event => event.type === "note-delta").map(event => event.text).join("")).toBe("真实说明");
  expect(output.findIndex(event => event.type === "note-delta")).toBeLessThan(output.findIndex(event => event.record?.type === "note"));
  expect(vi.mocked(callLLMStream).mock.calls[0][2]).toMatchObject({ maxTokens: 12000,
    reasoningEffort: "none", responseFormat: { type: "json_object" } });
  expect(output.find(event => event.type === "reasoning-delta")?.text).toBe("hidden-not-to-record");
  expect(JSON.stringify(output.filter(event => event.type === "record"))).not.toContain("hidden-not-to-record");
});
it.each([[scene.slice(0, -1), "stop"], [scene, "length"], [scene + "extra", "stop"]])(
  "never emits finish or complete for truncated or trailing output", async (content, reason) => {
    vi.mocked(callLLMStream).mockResolvedValue(upstream(content, reason));
    const output = await events(await POST(request()));
    expect(output.at(-1)?.type).toBe("error");
    expect(vi.mocked(callLLMStream).mock.calls[0][2]?.signal?.aborted).toBe(true);
    expect(output.some(event => event.type === "complete" || event.record?.type === "finish")).toBe(false);
  });
it('accepts an explicit DONE marker without a finish_reason only after validating the complete scene',async()=>{
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(scene,''));
  const output=await events(await POST(request()));
  expect(output.at(-1)?.type).toBe('complete');
  expect(callLLMStream).toHaveBeenCalledOnce();
});
it("sends actual editable scene fields without storage metadata on local edits", async () => {
  const base = [{ id: "heading", type: "text", x: 100, y: 60, text: "手工改过", fontFamily: 5, seed: 1, version: 8 }];
  vi.mocked(callLLMStream).mockResolvedValue(upstream(JSON.stringify({ action: "edit", note: "只改标题", title: "改过", elements: [
    { id: "heading", type: "text", x: 100, y: 60, text: "新标题", fontFamily: 5 },
  ] })));
  const response = await POST(new Request("http://localhost/api/excalidraw/stream", { method: "POST",
    body: JSON.stringify({ projectId: "p1", runId: "edit1", mode: "edit", prompt: "改标题", selectedIds: ["heading"],
      baseRevision: sceneEditSignature(base), elements: base }) }));
  expect((await events(response)).at(-1)?.type).toBe("complete");
  const input = JSON.parse(vi.mocked(callLLMStream).mock.calls[0][0][1].content as string);
  expect(input.currentScene).toEqual([{ id: "heading", type: "text", x: 100, y: 60, text: "手工改过", fontFamily: 5 }]);
  expect(input.selectedIds).toEqual(["heading"]);
});
it('explains an empty edit instead of claiming it was completed', async () => {
  vi.mocked(callLLMStream).mockResolvedValue(upstream(JSON.stringify({ action: 'edit', note: '已修改', title: '图', elements: [] })));
  const response = await POST(new Request('http://localhost/api/excalidraw/stream', { method: 'POST', body: JSON.stringify({
    projectId: 'p1', runId: 'empty-edit', mode: 'edit', prompt: '修改标题', baseRevision: '',
    elements: [{ id: 'heading', type: 'text', x: 0, y: 0, text: '标题' }],
  }) }));
  const output = await events(response);
  expect(output.at(-1)).toMatchObject({ type: 'error', message: expect.stringContaining('没有返回可执行的修改') });
  expect(output.some(event => event.type === 'complete')).toBe(false);
});

it.each([false, true])('accepts a model-chosen independent drawing without trigger words, selection=%s', async selected => {
  const base = [{ id: 'old-subject', type: 'rectangle', x: 0, y: 0, width: 180, height: 90 }];
  const prompt = '大学社团的活动审批流程，包含提交、审核、财务复核和批准';
  vi.mocked(callLLMStream).mockImplementation(async () => upstream(JSON.stringify({
    action: 'replace', note: '活动审批流程', title: '活动审批', removeIds: [],
    elements: [{ id: 'new-subject', type: 'rectangle', x: 100, y: 100, width: 180, height: 90 }],
  })));
  const response = await POST(new Request('http://localhost/api/excalidraw/stream', {
    method: 'POST', body: JSON.stringify({ projectId: 'p1', runId: `natural-intent-${selected}`,
      mode: 'edit', prompt, elements: base, selectedIds: selected ? ['old-subject'] : [], baseRevision: sceneEditSignature(base) }),
  }));
  const output = await events(response);
  const input = JSON.parse(vi.mocked(callLLMStream).mock.calls[0][0][1].content as string);
  expect(input.request).toBe(prompt);
  if (selected) {
    expect(output.at(-1)).toMatchObject({ type: 'error', message: '这次生成的图形结构未能完成，原画布已保留。请重试。',
      diagnostic: { stage: 'format', code: 'invalid-scene', reason: expect.stringContaining('选区修改不能替换整个画布') } });
    expect(output.some(event => event.type === 'complete')).toBe(false);
    return;
  }
  expect(output).toContainEqual(expect.objectContaining({ type: 'record', record: { type: 'action', action: 'replace' } }));
  expect(output.at(-1)?.type).toBe('complete');
});

it('streams a forward link to a named frame after resolving its members, without a model retry', async () => {
  vi.stubEnv('NATIVE_CONTENT_REVIEW','');
  const elements = [
    {id:'edge',type:'arrow',connection:{start:{id:'hall'},end:{id:'exit'}}},
    {id:'hall',type:'frame',name:'Main hall',x:0,y:0,width:500,height:300},
    {id:'desk',type:'rectangle',frameId:'hall',x:40,y:50,width:200,height:80},
    {id:'exit',type:'rectangle',x:600,y:50,width:120,height:80},
  ];
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(JSON.stringify({...JSON.parse(scene),elements})));
  const output=await events(await POST(request()));
  expect(output.at(-1)?.type).toBe('complete');
  expect(callLLMStream).toHaveBeenCalledOnce();
  expect(output.some(e=>e.type==='generation-reset')).toBe(false);
  const { NativeDesign } = await import('@/lib/excalidraw/native/design');
  const { recordSchema } = await import('@/lib/excalidraw/native/protocol');
  const design = new NativeDesign();
  for(const event of output) if(event.type==='record') {
    design.accept(recordSchema.parse(event.record));
    if(design.changes.has('edge')) expect(design.changes.get('hall')?.type).toBe('rectangle');
  }
  expect(design.changes.get('hall')).toMatchObject({x:0,y:0,width:500,height:300,children:expect.arrayContaining(['desk'])});
  expect(design.changes.get('desk')?.frameId).toBeNull();
  expect(design.changes.get('edge')?.connection).toMatchObject(elements[0].connection!);
});

it.each([
  ['Draw a swimlane diagram of a hiring process across the candidate, the recruiter, the hiring manager and the interview panel, from application to offer.', 'participant responsible', true],
  ['Draw a swimlane diagram including parallel interviews, salary approval and a rejection loop.', 'participant responsible', true],
  ['Draw an order approval flowchart.', 'Process or data flow', true],
  ['Draw a cartoon pineapple character.', 'Choose the composition freely', false],
] as const)('sends scope guidance through the real generate route without rewriting the request: %s',async(prompt,hint,structured)=>{
  vi.stubEnv('NATIVE_CONTENT_REVIEW','');
  vi.mocked(callLLMStream).mockResolvedValueOnce(upstream(scene));
  const req=new Request('http://localhost/api/excalidraw/stream',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({projectId:'p1',runId:'run1',prompt,mode:'generate',baseRevision:'',reasoningEffort:'none'})});
  const output=await events(await POST(req));
  expect(output.at(-1)?.type).toBe('complete');expect(callLLMStream).toHaveBeenCalledOnce();
  const messages=vi.mocked(callLLMStream).mock.calls[0][0];
  const system=String(messages.find(m=>m.role==='system')?.content);
  expect(system).toContain(hint);expect(system.includes('Preserve every requested participant')).toBe(structured);
  expect(JSON.stringify(messages.filter(m=>m.role==='user'))).toContain(prompt);
});

const deletionBase=['a','b'].map((id,i)=>({id,type:'rectangle',x:i*240,y:0,width:180,height:100,version:1,versionNonce:1}));
const deletionRequest=(selectedIds:string[]=[])=>new Request('http://localhost/api/excalidraw/stream',{
 method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
   projectId:'p1',runId:'delete-fixture',mode:'edit',prompt:'Delete the requested nodes, without drawing anything else.',
   elements:deletionBase,selectedIds,baseRevision:sceneEditSignature(deletionBase),reasoningEffort:'none'
 }),
});
it.each([true,false].flatMap(elementsField=>[true,false].map(all=>({elementsField,all}))))(
 'streams only valid remove records and completes (empty elements explicit=$elementsField, deletes all=$all)',
 async({elementsField,all})=>{
   vi.stubEnv('NATIVE_CONTENT_REVIEW','');
   const ids=all?['a','b']:['a'];
   const provider=JSON.stringify({action:'edit',note:'Removed requested nodes',title:'Edited drawing',removeIds:ids,
     ...(elementsField?{elements:[]}: {})});
   vi.mocked(callLLMStream).mockImplementation(async()=>upstream(provider));
   const output=await events(await POST(deletionRequest(all?[]:['a'])));
   const records=output.filter(e=>e.type==='record').map(e=>e.record);
   expect(output.at(-1)).toMatchObject({type:'complete',title:'Edited drawing'});
   expect(output.some(e=>e.type==='generation-reset')).toBe(false);
   expect(records.filter(r=>r.type==='upsert')).toEqual([]);
   expect(records.filter(r=>r.type==='remove').flatMap(r=>r.ids)).toEqual(ids);
   expect(records.at(-1)).toEqual({type:'finish',title:'Edited drawing'});
   expect(callLLMStream).toHaveBeenCalledTimes(1);
 });
it.each([
 ['empty response','',[]],
 ['no-op edit',JSON.stringify({action:'edit',note:'Nothing',title:'Empty',removeIds:[],elements:[]}),[]],
 ['unknown deletion',JSON.stringify({action:'edit',note:'Remove',title:'Invalid',removeIds:['missing'],elements:[]}),[]],
 ['outside selection',JSON.stringify({action:'edit',note:'Remove',title:'Invalid',removeIds:['b'],elements:[]}),['a']],
 ['duplicate IDs',JSON.stringify({action:'edit',note:'Remove',title:'Invalid',removeIds:['a','a'],elements:[]}),[]],
 ['empty replacement',JSON.stringify({action:'replace',note:'Empty',title:'Invalid',removeIds:[],elements:[]}),[]],
 ['unsupported provider NDJSON','{"type":"action","action":"edit"}\n{"type":"remove","ids":["a"]}\n{"type":"finish","title":"Edited"}',[]],
] as [string,string,string[]][])('rejects %s without reporting a successful edit',async(_label,body,selectedIds)=>{
 vi.stubEnv('NATIVE_CONTENT_REVIEW','');
 vi.mocked(callLLMStream).mockImplementation(async()=>upstream(body));
 const output=await events(await POST(deletionRequest(selectedIds)));
 expect(output.at(-1)?.type).toBe('error');
 expect(output.some(e=>e.type==='complete')).toBe(false);
});
