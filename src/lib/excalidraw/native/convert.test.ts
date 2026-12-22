import { expect, it, vi } from "vitest";
import { NativeDesign } from "./design";
import { recordSchema } from "./protocol";
import { NativeSceneConverter } from "./convert";
import { inspectNativeReadability } from './inspection';
import {loadSkeletonFonts} from '@/lib/converter/loadSkeletonFonts';
import { createNativeChatEdit, advanceNativeChatEdit } from './chatEditAction';
import { planEdits } from './editPlan';

vi.mock("@/lib/converter/loadSkeletonFonts", () => ({ loadSkeletonFonts: vi.fn() }));
vi.mock("@excalidraw/excalidraw", () => ({ FONT_FAMILY: { Excalifont: 5, Helvetica: 2, Nunito: 6 },
  getCommonBounds: (elements: Array<Record<string, number>>) => [Math.min(...elements.map(e => e.x)), Math.min(...elements.map(e => e.y)),
    Math.max(...elements.map(e => e.x + e.width)), Math.max(...elements.map(e => e.y + e.height))],
  restoreElements: (elements: Array<Record<string, unknown>>) => elements,
  convertToExcalidrawElements: (source: Array<Record<string, unknown>>) => source.flatMap(element => {
    const start = element.start as { id: string } | undefined;
    const end = element.end as { id: string } | undefined;
    const label = element.label as { id: string; text: string } | undefined;
    const freeText = element.type === "text" && !element.containerId;
    const horizontal = element.textAlign === "center" ? 100 : element.textAlign === "right" ? 200 : 0;
    const vertical = element.verticalAlign === "middle" ? 15 : element.verticalAlign === "bottom" ? 30 : 0;
    return [{ ...element, ...(freeText ? { width:200,height:30,x: Number(element.x) - horizontal, y: Number(element.y) - vertical } : {}),
      ...(start ? { startBinding: { elementId: start.id } } : {}),
      ...(end ? { endBinding: { elementId: end.id } } : {}) },
    ...(label ? [{ ...label, id: label.id, type: "text", text: label.text, originalText: label.text,
      containerId: element.id, groupIds: element.groupIds }] : [])];
  }) }));

it('renders one immutable draft while the SSE reader accepts newer elements during font loading',async()=>{
  let release!:()=>void;
  vi.mocked(loadSkeletonFonts).mockImplementationOnce(()=>new Promise<void>(resolve=>{release=resolve;}));
  const design=new NativeDesign();
  design.accept(recordSchema.parse({type:'upsert',elements:[{id:'a',type:'rectangle',x:0,y:0,width:100,height:80}]}));
  const converter=new NativeSceneConverter(design),pending=converter.render();
  await vi.waitFor(()=>expect(release).toBeTypeOf('function'));
  design.accept(recordSchema.parse({type:'upsert',elements:[{id:'b',type:'rectangle',x:200,y:0,width:100,height:80}]}));
  release();expect((await pending).map(e=>e.id)).toEqual(['a']);
  expect((await converter.render()).map(e=>e.id)).toEqual(['a','b']);
});

it('streams connected mind-map branches without publishing overlapping orphan topics', async () => {
  const design = new NativeDesign(), converter = new NativeSceneConverter(design, 'Draw a mind map');
  const topics = ['root', 'a', 'b', 'c'];
  design.accept(recordSchema.parse({ type: 'upsert', elements: topics.flatMap(id => [
    { id, type: 'rectangle', x: 200, y: 200, width: 140, height: 80, children: [id + '-text'] },
    { id: id + '-text', type: 'text', x: 210, y: 220, text: id, fontSize: 20, width: 100, height: 25 },
  ]) }));
  expect(await converter.render()).toEqual([]);
  const edge = (id: string) => ({ id: `edge-${id}`, type: 'arrow', connection: { start: { id: 'root' }, end: { id } } });
  design.accept(recordSchema.parse({ type: 'upsert', elements: ['a', 'b'].map(edge) }));
  const preview = await converter.render();
  expect(preview.some(e => e.id === 'a')).toBe(true);
  expect(preview.some(e => e.id === 'c' || e.id === 'c-text')).toBe(false);
  design.accept(recordSchema.parse({ type: 'upsert', elements: [edge('c')] }));
  const grown = await converter.render();
  design.accept(recordSchema.parse({ type: 'finish', title: 'Mind map' }));
  const final = await converter.render(true);
  for (const id of topics) {
    const before = grown.find(e => e.id === id)!, after = final.find(e => e.id === id)!;
    expect([after.x, after.y, after.width, after.height]).toEqual([before.x, before.y, before.width, before.height]);
  }
});

it('renders a declared inner convergence as measured rows and follows the actual subjects with their links', async () => {
  const design = new NativeDesign();
  const records = [
    { id: 'scope', type: 'rectangle', x: 0, y: 100, width: 600, height: 300,
      children: ['a', 'b', 'shared'], contentRows: [['a', 'b'], ['shared']] },
    { id: 'a', type: 'rectangle', x: 30, y: 180, width: 100, height: 60 },
    { id: 'b', type: 'rectangle', x: 180, y: 180, width: 100, height: 60 },
    { id: 'shared', type: 'rectangle', x: 330, y: 180, width: 220, height: 60 },
    { id: 'note', type: 'rectangle', x: 700, y: 120, width: 180, height: 160 },
    ...['a', 'b'].map(id => ({ id: `edge-${id}`, type: 'arrow', connection: {
      start: { id, side: 'bottom' }, end: { id: 'shared', side: 'top' } } })),
  ];
  design.accept(recordSchema.parse({ type: 'upsert', elements: records }));
  design.accept({ type: 'finish', title: '范围内的汇聚结构' });
  const result = await new NativeSceneConverter(design).render(true);
  const byId = new Map(result.map(e => [e.id, e])), hub = byId.get('shared')!;
  expect(byId.get('a')!.y).toBe(byId.get('b')!.y);
  expect(Number(hub.y)).toBeGreaterThan(Number(byId.get('a')!.y) + 60);
  expect(byId.get('note')).toMatchObject(records[4]);
  expect(result.filter(e => e.type === 'arrow')).toHaveLength(2);
  for (const id of ['a', 'b']) {
    const edge = byId.get(`edge-${id}`)!;
    expect(edge.startBinding).toMatchObject({ elementId: id });
    expect(edge.endBinding).toMatchObject({ elementId: 'shared' });
    const last = (edge.points as number[][]).at(-1)!;
    expect(Number(edge.y) + last[1]).toBeCloseTo(Number(hub.y), -1);
  }
});
it('preserves an explicit top contact through the complete measured routing pipeline',async()=>{
  const design=new NativeDesign();
  design.accept(recordSchema.parse({type:'upsert',elements:[
    {id:'a',type:'rectangle',x:0,y:0,width:100,height:80},{id:'b',type:'rectangle',x:240,y:0,width:100,height:80},
    {id:'edge',type:'arrow',connection:{start:{id:'a',side:'top'},end:{id:'b'}}},
  ]}));
  design.accept({type:'finish',title:'固定顶侧连接'});
  const result=await new NativeSceneConverter(design).render(true),edge=result.find(e=>e.id==='edge')!;
  expect([edge.x,edge.y]).toEqual([50,0]);
});
it('coordinates sequence lifelines before the finish record arrives',async()=>{
  const design=new NativeDesign();
  design.accept(recordSchema.parse({type:'upsert',elements:[
    {id:'a',type:'rectangle',x:0,y:0,width:100,height:40},{id:'b',type:'rectangle',x:200,y:0,width:100,height:40},
    {id:'life-a',type:'line',x:50,y:40,points:[[0,0],[0,100]],strokeStyle:'dashed'},
    {id:'life-b',type:'line',x:250,y:40,points:[[0,0],[0,100]],strokeStyle:'dashed'},
    {id:'message',type:'arrow',x:50,y:160,points:[[0,0],[200,0]],start:{id:'life-a'},end:{id:'life-b'}},
  ]}));
  const converter=new NativeSceneConverter(design,'绘制请求时序图');
  const before=await converter.render();design.accept({type:'finish',title:'请求时序图'});
  const after=await converter.render(true);
  expect(before.find(e=>e.id==='life-a')?.height).toBe(152);
  const geometry=(scene:typeof before)=>scene.map(({id,x,y,width,height,points})=>({id,x,y,width,height,points}));
  expect(geometry(before)).toEqual(geometry(after));
});
it('keeps a model-selected sequence title effective when the user describes messages without naming the notation',async()=>{
  const design=new NativeDesign();
  design.title='登录时序图';
  design.accept(recordSchema.parse({type:'upsert',elements:[
    {id:'a',type:'rectangle',x:0,y:0,width:100,height:40},{id:'b',type:'rectangle',x:200,y:0,width:100,height:40},
    {id:'life-a',type:'line',x:50,y:40,points:[[0,0],[0,100]],strokeStyle:'dashed'},
    {id:'life-b',type:'line',x:250,y:40,points:[[0,0],[0,100]],strokeStyle:'dashed'},
    {id:'message',type:'arrow',x:50,y:160,points:[[0,0],[200,0]],start:{id:'life-a'},end:{id:'life-b'}},
  ]}));
  expect((await new NativeSceneConverter(design,'画客户端发请求、服务端确认的交互过程').render())
    .find(e=>e.id==='life-a')?.height).toBe(152);
});

it('recovers impossible declared faces without dropping a relationship or moving its subjects', async () => {
  const design = new NativeDesign();
  design.accept({ type: 'upsert', elements: [
    { id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 80 },
    { id: 'b', type: 'rectangle', x: 50, y: 0, width: 100, height: 80 },
    { id: 'edge', type: 'arrow', x: 0, y: 0, connection: { start: { id: 'a', side: 'right' }, end: { id: 'b', side: 'left' } } },
  ] });
  design.accept({ type: 'finish', title: '概览' });
  const converter = new NativeSceneConverter(design);
  const preview=await converter.render(),final=await converter.render(true);
  expect(final.map(e=>e.id)).toEqual(['a','b','edge']);
  expect(final.find(e=>e.id==='edge')?.points).toEqual(preview.find(e=>e.id==='edge')?.points);
  expect(final.find(e=>e.id==='a')).toMatchObject({x:0,y:0});
  expect(final.find(e=>e.id==='b')).toMatchObject({x:50,y:0});
  expect([...converter.omittedConnections]).toEqual([]);
});

it('defers a preview connector until forward-referenced children are measurable, but rejects unfinished geometry', async () => {
  const design = new NativeDesign();
  design.accept({ type: 'upsert', elements: [
    { id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 80, children: ['late'] },
    { id: 'b', type: 'rectangle', x: 0, y: 220, width: 100, height: 80 },
    { id: 'edge', type: 'arrow', x: 0, y: 0, connection: { start: { id: 'a', side: 'bottom' }, end: { id: 'b', side: 'top' } } },
  ] });
  const converter = new NativeSceneConverter(design);
  expect((await converter.render()).some(e => e.id === 'edge')).toBe(false);
  await expect(converter.render(true)).rejects.toThrow();
  design.accept({ type: 'upsert', elements: [{ id: 'late', type: 'ellipse', x: 20, y: 20, width: 20, height: 20 }] });
  design.accept({ type: 'finish', title: '前向引用' });
  expect((await converter.render(true)).find(e => e.id === 'edge')).toMatchObject({ startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' } });
});

it('keeps explicitly declared outer channels outside final port coordination', async () => {
  const design = new NativeDesign();
  design.accept({ type: 'upsert', elements: [
    { id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 80 },
    { id: 'b', type: 'rectangle', x: 0, y: 220, width: 100, height: 80 },
    { id: 'edge', type: 'arrow', x: 0, y: 0, connection: { start: { id: 'a', side: 'right' }, end: { id: 'b', side: 'right' },
      channels: [{ axis: 'x', side: 'max', of: ['a', 'b'], gap: 40 }] } },
  ] });
  design.accept({ type: 'finish', title: '声明通道' });
  const converter = new NativeSceneConverter(design);
  const preview = (await converter.render()).find(e => e.id === 'edge');
  expect((await converter.render(true)).find(e => e.id === 'edge')?.points).toEqual(preview?.points);
});

it('routes new obstructed arrows identically in previews and final output and leaves manual paths intact', async () => {
  const nodes = [
    { id: 'a', type: 'rectangle' as const, x: 0, y: 0, width: 80, height: 60 },
    { id: 'b', type: 'rectangle' as const, x: 400, y: 0, width: 80, height: 60 },
    { id: 'block', type: 'rectangle' as const, x: 180, y: -20, width: 100, height: 100 },
  ];
  const arrow = { id: 'edge', type: 'arrow' as const, x: 80, y: 30, points: [[0, 0], [320, 0]] as [number, number][],
    start: { id: 'a' }, end: { id: 'b' } };
  const design = new NativeDesign();design.accept({ type: 'upsert', elements: [...nodes, arrow] });
  design.accept({ type: 'finish', title: '路径' });
  const converter = new NativeSceneConverter(design), preview = await converter.render(), final = await converter.render(true);
  expect(preview.find(element => element.id === 'edge')?.points).toEqual(final.find(element => element.id === 'edge')?.points);
  expect(final.find(element => element.id === 'edge')?.points).not.toEqual(arrow.points);
  expect(inspectNativeReadability(final)).toEqual([]);
  expect(final.filter(element => element.type !== 'arrow')).toEqual(preview.filter(element => element.type !== 'arrow'));
  expect(await converter.render(true)).toEqual(final);
  const manual = new NativeDesign(preview);manual.accept({ type: 'finish', title: '手动路径' });
  expect((await new NativeSceneConverter(manual).render(true)).find(element => element.id === 'edge')).toEqual(preview.find(element => element.id === 'edge'));
});

it.each([['left', 'top'], ['center', 'middle'], ['right', 'bottom']] as const)(
  "keeps upper-left free-text bounds on %s/%s edits and new text", async (textAlign, verticalAlign) => {
    const existing = { id: "heading", type: "text", x: 400, y: 120, width: 200, height: 30,
      text: "旧标题", textAlign, verticalAlign, seed: 4, versionNonce: 9 };
    const design = new NativeDesign([existing]);
    design.accept(recordSchema.parse({ type: "upsert", elements: [
      { id: "heading", type: "text", x: 400, y: 120, text: "改过的标题", textAlign, verticalAlign },
      { id: "new", type: "text", x: 400, y: 120, text: "新文字", textAlign: "center" },
    ] }));
    design.accept({ type: "finish", title: "改字" });
    const result = await new NativeSceneConverter(design).render(true);
    expect(result.find(element => element.id === "heading")).toMatchObject({ x: 400, y: 120, text: "改过的标题", seed: 4 });
    expect(result.find(element => element.id === "new")?.x).toBe(400);
    expect(design.base.get("heading")).toEqual(existing);
  });
it("aligns newly measured text inside its declared box rather than shifting the entire box",async()=>{
  const design=new NativeDesign();design.accept({type:"upsert",elements:[{id:"box-label",type:"text",x:40,y:50,width:300,height:60,text:"说明",textAlign:"center",verticalAlign:"middle"}]});
  design.accept({type:"finish",title:"文字框"});
  expect((await new NativeSceneConverter(design).render(true))[0]).toMatchObject({x:90,y:65,width:200,height:30});
});

it("keeps text and its native editing source synchronized while preserving untouched elements", async () => {
  const untouched = { id: "card", type: "rectangle", x: 60, y: 40, width: 200, height: 100, seed: 7, versionNonce: 10 };
  const design = new NativeDesign([
    { id: "title", type: "text", x: 20, y: 10, text: "旧标题", originalText: "旧标题", seed: 4, versionNonce: 9 }, untouched,
  ]);
  design.accept({ type: "upsert", elements: [{ id: "title", type: "text", x: 20, y: 10, text: "新标题", fontFamily: 5 }] });
  design.accept({ type: "finish", title: "新标题" });
  const converter = new NativeSceneConverter(design);
  const first = await converter.render(true);
  expect(first.find(element => element.id === "title")).toMatchObject({ text: "新标题", originalText: "新标题", seed: 4 });
  expect(first.find(element => element.id === "card")).toEqual(untouched);
  expect(first.find(element => element.id === "title")?.versionNonce).not.toBe(9);
  expect(await converter.render(true)).toEqual(first);
});

it("keeps newly generated bound arrows and their labels out of draggable groups without changing relationships", async () => {
  const design = new NativeDesign();
  design.accept({ type: "upsert", elements: [
    { id: "a", type: "rectangle", x: 0, y: 0, width: 100, height: 100, groupIds: ["region"] },
    { id: "b", type: "rectangle", x: 300, y: 0, width: 100, height: 100, groupIds: ["region"] },
    { id: "edge", type: "arrow", x: 100, y: 50, points: [[0, 0], [200, 0]],
      start: { id: "a" }, end: { id: "b" }, groupIds: ["region"], label: { text: "调用" } },
    { id: "decorative", type: "arrow", x: 0, y: 200, points: [[0, 0], [200, 0]], groupIds: ["region"] },
  ] });
  design.accept({ type: "finish", title: "分组" });
  const converter = new NativeSceneConverter(design);
  const result = await converter.render(true);
  expect(result.find(element => element.id === "a")?.groupIds).toEqual(["region"]);
  expect(result.find(element => element.id === "edge")).toMatchObject({ id: "edge", groupIds: [],
    startBinding: { elementId: "a" }, endBinding: { elementId: "b" } });
  expect(result.find(element => element.id === "edge__label")).toMatchObject({ groupIds: [], containerId: null, text: "调用",
    customData: { autoFlowConnectorCaption: { arrowId: 'edge', captionId: 'edge__label' } } });
  expect(result.find(element => element.id === "decorative")?.groupIds).toEqual(["region"]);
  expect(await converter.render(true)).toEqual(result);
});

it("preserves existing manual connector groups during unrelated and explicit AI edits", async () => {
  const arrow = { id: "edge", type: "arrow", x: 100, y: 50, points: [[0, 0], [200, 0]],
    startBinding: { elementId: "a" }, endBinding: { elementId: "b" }, groupIds: ["manual"], seed: 7 };
  const base = [arrow,
    { id: "a", type: "rectangle", x: 0, y: 0, width: 100, height: 100 },
    { id: "b", type: "rectangle", x: 300, y: 0, width: 100, height: 100 },
  ];
  const untouched = new NativeDesign(base);
  untouched.accept({ type: "finish", title: "旧文档" });
  expect((await new NativeSceneConverter(untouched).render(true)).find(element => element.id === "edge")).toEqual(arrow);
  const edited = new NativeDesign(base);
  edited.accept({ type: "upsert", elements: [{ id: "edge", type: "arrow", x: 100, y: 50,
    points: [[0, 0], [200, 0]], start: { id: "a" }, end: { id: "b" }, strokeColor: "#123456" }] });
  edited.accept({ type: "finish", title: "改色" });
  expect((await new NativeSceneConverter(edited).render(true)).find(element => element.id === "edge"))
    .toMatchObject({ groupIds: ["manual"], seed: 7, strokeColor: "#123456" });
});

it.each([false, true])("reflows an existing bound label once when its card is resized (label update: %s)", async updateLabel => {
  const label = { id: "owned-text", type: "text", x: 100, y: 100, text: "说明", originalText: "说明",
    containerId: "card", fontSize: 18, textAlign: "center", verticalAlign: "middle", strokeColor: "#123456", groupIds: [], seed: 8 };
  const untouched = { id: "note", type: "text", x: 700, y: 900, text: "手动说明", groupIds: ["manual"], seed: 4 };
  const design = new NativeDesign([label, untouched, { id: "card", type: "rectangle", x: 60, y: 80, width: 400, height: 100,
    boundElements: [{ id: label.id, type: "text" }] }]);
  design.accept({ type: "upsert", elements: [{ id: "card", type: "rectangle", x: 300, y: 120, width: 140, height: 100 },
    ...(updateLabel ? [{ id: label.id, type: "text" as const, x: 320, y: 140, text: "更新后的完整说明", fontSize: 16 }] : [])] });
  design.accept({ type: "finish", title: "尺寸修改" });
  const converter = new NativeSceneConverter(design), result = await converter.render(true);
  expect(result.filter(element => element.id === label.id)).toHaveLength(1);
  expect(result.find(element => element.id === "card")).toMatchObject({ x: 300, y: 120, width: 140,
    label: { id: label.id, text: updateLabel ? "更新后的完整说明" : "说明" } });
  expect(result.find(element => element.id === label.id)).toMatchObject({ containerId: "card", seed: 8,
    text: updateLabel ? "更新后的完整说明" : "说明", strokeColor: "#123456", groupIds: [], fontSize: updateLabel ? 16 : 18 });
  expect(result.find(element => element.id === untouched.id)).toEqual(untouched);
  expect(await converter.render(true)).toEqual(result);
});

it("preserves an existing label during a card style-only edit", async () => {
  const label = { id: "owned-text", type: "text", x: 100, y: 100, text: "手工标签", containerId: "card", seed: 8 };
  const design = new NativeDesign([label, { id: "card", type: "rectangle", x: 60, y: 80, width: 400, height: 100,
    boundElements: [{ id: label.id, type: "text" }] }]);
  design.accept({ type: "upsert", elements: [{ id: "card", type: "rectangle", x: 60, y: 80, width: 400, height: 100,
    backgroundColor: "#ffffff" }] });
  design.accept({ type: "finish", title: "改色" });
  expect((await new NativeSceneConverter(design).render(true)).find(element => element.id === label.id)).toEqual(label);
});

it("accepts a free arrow end and explicitly unbinds only the requested end on edits", async () => {
  const base = [
    { id: "a", type: "rectangle", x: 0, y: 0, width: 100, height: 100 },
    { id: "b", type: "rectangle", x: 300, y: 0, width: 100, height: 100 },
    { id: "edge", type: "arrow", x: 100, y: 50, points: [[0, 0], [200, 0]],
      startBinding: { elementId: "a" }, endBinding: { elementId: "b" } },
  ];
  const design = new NativeDesign(base);
  design.accept(recordSchema.parse({ type: "upsert", elements: [{ id: "edge", type: "arrow", x: 100, y: 50,
    points: [[0, 0], [200, 0]], start: null }] }));
  design.accept({ type: "finish", title: "解绑一端" });
  const edge = (await new NativeSceneConverter(design).render(true)).find(element => element.id === "edge");
  expect(edge).toMatchObject({ startBinding: null, endBinding: { elementId: "b" } });
  expect(base[2].startBinding).toEqual({ elementId: "a" });
});

it("updates bound text through its existing owner without replacing a fitting untouched card", async () => {
  const card = { id: "card", type: "rectangle", x: 60, y: 80, width: 400, height: 100, seed: 5,
    boundElements: [{ id: "owned-text", type: "text" }] };
  const design = new NativeDesign([card, { id: "owned-text", type: "text", x: 100, y: 100, text: "旧内容",
    originalText: "旧内容", containerId: "card", fontSize: 18, textAlign: "center", verticalAlign: "middle" }]);
  design.accept({ type: "upsert", elements: [{ id: "owned-text", type: "text", x: 100, y: 100, text: "新的说明" }] });
  design.accept({ type: "finish", title: "改标签" });
  const result = await new NativeSceneConverter(design).render(true);
  expect(result.find(element => element.id === "card")).toEqual(card);
  expect(result.filter(element => element.id === "owned-text")).toHaveLength(1);
  expect(result.find(element => element.id === "owned-text"))
    .toMatchObject({ text: "新的说明", originalText: "新的说明", containerId: "card", fontSize: 18, textAlign: "center" });
});

it("lets existing AI-redesigned connectors follow cards instead of moving with visual groups", async () => {
  const design = new NativeDesign([
    { id: "a", type: "rectangle", x: 0, y: 0, width: 100, height: 100 },
    { id: "b", type: "rectangle", x: 300, y: 0, width: 100, height: 100 },
    { id: "edge", type: "arrow", x: 100, y: 50, points: [[0, 0], [200, 0]], groupIds: ["region"],
      startBinding: { elementId: "a" }, endBinding: { elementId: "b" } },
  ]);
  design.accept({ type: "upsert", elements: [{ id: "edge", type: "arrow", x: 110, y: 50, points: [[0, 0], [190, 0]],
    start: { id: "a" }, end: { id: "b" }, groupIds: ["region"] }] });
  design.accept({ type: "finish", title: "重排" });
  expect((await new NativeSceneConverter(design).render(true)).find(element => element.id === "edge"))
    .toMatchObject({ groupIds: [], startBinding: { elementId: "a" }, endBinding: { elementId: "b" } });
});

it('follows a locally moved target with its existing arrow and owned label while preserving unrelated geometry', async () => {
  const untouched = { id: 'unrelated', type: 'ellipse', x: 900, y: 600, width: 80, height: 80, seed: 6 };
  const design = new NativeDesign([
    { id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 100 },
    { id: 'b', type: 'rectangle', x: 400, y: 0, width: 100, height: 100 },
    { id: 'edge', type: 'arrow', x: 100, y: 50, width: 300, height: 0, points: [[0, 0], [300, 0]],
      startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' }, groupIds: ['manual'],
      strokeColor: '#1971c2', seed: 7, versionNonce: 9, boundElements: [{ id: 'edge-label', type: 'text' }] },
    { id: 'edge-label', type: 'text', x: 220, y: 30, text: '请求', originalText: '请求',
      containerId: 'edge', fontSize: 18, strokeColor: '#1971c2', seed: 4, versionNonce: 8 }, untouched,
  ]);
  design.accept({ type: 'upsert', elements: [{ id: 'b', type: 'rectangle', x: 650, y: 0, width: 100, height: 100 }] });
  design.accept({ type: 'finish', title: '局部移动' });
  const converter = new NativeSceneConverter(design), result = await converter.render(true);
  expect(result.find(element => element.id === 'edge')).toMatchObject({ points: [[0, 0], [550, 0]],
    groupIds: ['manual'], strokeColor: '#1971c2', seed: 7, endBinding: { elementId: 'b' } });
  expect(result.find(element => element.id === 'edge')?.versionNonce).not.toBe(9);
  expect(result.filter(element => element.id === 'edge-label')).toHaveLength(1);
  expect(result.find(element => element.id === 'edge-label')).toMatchObject({ text: '请求', containerId: 'edge', strokeColor: '#1971c2' });
  expect(result.find(element => element.id === untouched.id)).toEqual(untouched);
  expect(await converter.render(true)).toEqual(result);
});

it.each([
  ['default',5,5,.4,1.7],
  ['handdrawn',5,5,1,1.7],
  ['plain',2,2,0,0],
] as const)('applies %s to cards, free text and declarative connectors in preview and final', async (style,cardFont,otherFont,rough,authoredRough) => {
  const design = new NativeDesign();
  const longBody = 'Exchange an authorization token and retain the full request history without truncating labels.';
  design.accept(recordSchema.parse({type:'upsert',elements:[
    {id:'auth',type:'rectangle',x:20,y:50,width:280,height:130,emphasis:'peer',
      children:['auth-title','auth-body'],contentSlots:{title:'auth-title',body:'auth-body',artwork:[],layout:'text'}},
    {id:'auth-title',type:'text',x:45,y:70,text:'Authentication',fontFamily:5},
    {id:'auth-body',type:'text',x:45,y:94,text:longBody,fontFamily:5},
    {id:'db',type:'rectangle',x:400,y:50,width:220,height:118,roughness:1.7,label:{text:'存储'}},
    {id:'heading',type:'text',x:20,y:0,text:'票据 OCR',fontSize:30},
    {id:'link',type:'arrow',emphasis:'focus',connection:{start:{id:'auth'},end:{id:'db'}},label:{text:'提交请求'}},
  ]}));
  const converter = new NativeSceneConverter(design,'Draw an architecture diagram',style);
  const preview = await converter.render();
  design.accept({type:'finish',title:'票据 OCR'});
  for (const scene of [preview,await converter.render(true)]) {
    const find = (id:string) => scene.find(e=>e.id===id);
    expect(find('auth-title')).toMatchObject({fontFamily:cardFont,text:'Authentication'});
    expect(find('auth-body')).toMatchObject({fontFamily:cardFont,originalText:longBody,text:longBody});
    expect(find('heading')).toMatchObject({fontFamily:otherFont});
    expect(find('db__label')).toMatchObject({fontFamily:otherFont});
    expect(find('link__label')).toMatchObject({fontFamily:otherFont});
    expect(find('auth')).toMatchObject({roughness:rough});
    expect(find('db')).toMatchObject({roughness:authoredRough});
    expect(find('link')).toMatchObject({roughness:rough,startBinding:{elementId:'auth'},endBinding:{elementId:'db'}});
  }
});

it('does not apply a fresh appearance to existing artwork during an ordinary title edit', async () => {
  const existing = [
    {id:'handmade',type:'rectangle',x:20,y:50,width:280,height:130,roughness:2.5},
    {id:'title',type:'text',x:45,y:70,text:'Old Title',fontFamily:5,width:160,height:25},
  ];
  const design = new NativeDesign(existing);
  design.accept(recordSchema.parse({type:'upsert',elements:[
    {id:'title',type:'text',x:45,y:70,text:'New Title',fontFamily:5},
  ]}));
  design.accept({type:'finish',title:'Another title'});
  const result = await new NativeSceneConverter(design,'No hand-drawn lines', 'plain').render(true);
  expect(result.find(e=>e.id==='handmade')).toEqual(existing[0]);
  expect(result.find(e=>e.id==='title')).toMatchObject({text:'New Title',fontFamily:5});
});

it('repairs only obstructed model-declared routes on a fresh workbench canvas, keeping user-pinned routing',async()=>{
  async function draw(prompt:string,blocked:boolean){
    const design=new NativeDesign();
    const nodes=[{id:'start',type:'rectangle',x:0,y:80,width:80,height:60},
      {id:'end',type:'rectangle',x:500,y:80,width:80,height:60},
      {id:'middle',type:'rectangle',x:200,y:blocked?155:280,width:100,height:75}];
    design.accept(recordSchema.parse({type:'upsert',elements:[...nodes,{id:'edge',type:'arrow',
      connection:{start:{id:'start',side:'right'},end:{id:'end',side:'left'},channels:[{axis:'y',side:'max',of:['start','end'],gap:40}]}}]}));
    design.accept(recordSchema.parse({type:'finish',title:'Sample'}));
    return new NativeSceneConverter(design,prompt,undefined,{preserveComposition:true}).render(true);
  }
  const reports=[await draw('Illustrate the handoff',true),await draw('Illustrate the handoff, keep all routes',true),await draw('Illustrate the handoff',false),await draw('Illustrate the handoff, keep all routes',false)];
  const edge=(s:typeof reports[number])=>s.find(e=>e.id==='edge')!;
  expect(edge(reports[0]).points).not.toEqual(edge(reports[1]).points);
  expect(edge(reports[2]).points).toEqual(edge(reports[3]).points);
  expect(edge(reports[0]).startBinding).toMatchObject({elementId:'start'});expect(edge(reports[0]).endBinding).toMatchObject({elementId:'end'});
});

it("deduplicates identical committed reverse references on an edited host without touching other old hosts",async()=>{
  const nodes=["a","b"].map(id=>({id,type:"rectangle" as const,x:id==='a'?0:600,y:20,width:160,height:90,
    boundElements:[{id:id+'-label',type:'text'},{type:'text',id:id+'-label'}]}));
  const labels=nodes.map(node=>({id:node.id+'-label',type:'text',x:node.x+20,y:40,text:'Label',containerId:node.id}));
  const design=new NativeDesign([...nodes,...labels]);
  design.accept({type:'upsert',elements:[{...nodes[0],backgroundColor:'#a7f3d0'}]});
  design.accept({type:'finish',title:'Changed'});
  const scene=await new NativeSceneConverter(design).render(true);
  expect(scene.find(e=>e.id==='a')?.boundElements).toEqual([{id:'a-label',type:'text'}]);
  expect(scene.find(e=>e.id==='b')?.boundElements).toEqual(nodes[1].boundElements);
});

it('deletes only the chosen node, its bound label, incident arrows and their owned captions', async()=>{
  const a={id:'a',type:'rectangle',x:20,y:20,width:90,height:55,boundElements:[{id:'al',type:'text'},{id:'edge',type:'arrow'}]};
  const b={...a,id:'b',x:240,boundElements:[{id:'bl',type:'text'},{id:'edge',type:'arrow'},{id:'keep',type:'arrow'}]};
  const c={...a,id:'c',x:440,boundElements:[{id:'keep',type:'arrow'}]};
  const al={id:'al',type:'text',x:45,y:35,text:'A',containerId:'a'};
  const bl={...al,id:'bl',x:265,text:'B',containerId:'b'};
  const edge={id:'edge',type:'arrow',x:110,y:45,points:[[0,0],[130,0]],startBinding:{elementId:'a'},endBinding:{elementId:'b'}};
  const cap={id:'cap',type:'text',x:180,y:70,text:'edge caption',customData:{autoFlowConnectorCaption:{arrowId:'edge',captionId:'cap'}}};
  const keep={...edge,id:'keep',x:330,startBinding:{elementId:'b'},endBinding:{elementId:'c'}};
  const free={id:'note',type:'text',x:1,y:1,text:'unrelated note'};
  const before=[a,al,b,bl,edge,cap,c,keep,free];
  const d=new NativeDesign(before,['a']);d.accept({type:'remove',ids:['a']});d.accept({type:'finish',title:'Delete node'});
  const elements=await new NativeSceneConverter(d,'delete selected node').render(true);
  expect(elements.map(e=>e.id)).toEqual(['b','bl','c','keep','note']);
  expect(elements.find(e=>e.id==='b')?.boundElements).toEqual([{id:'bl',type:'text'},{id:'keep',type:'arrow'}]);
  expect(elements.find(e=>e.id==='bl')).toEqual(bl);
  expect(elements.find(e=>e.id==='c')).toEqual(c);
  expect(elements.find(e=>e.id==='keep')).toEqual(keep);
  expect(elements.find(e=>e.id==='note')).toEqual(free);
  const plan=planEdits(before,elements,['a']);
  const applied=plan.select(plan.defaults).elements;
  const action=createNativeChatEdit(before,applied,'draft');
  const manual=applied.map(e=>e.id==='note'?{...e,text:'changed independently'}:e);
  const undone=advanceNativeChatEdit(manual,action,'draft');
  expect(undone.elements.filter(e=>!e.isDeleted).map(e=>e.id)).toEqual(before.map(e=>e.id));
  expect(undone.elements.find(e=>e.id==='note')?.text).toBe('changed independently');
  const reapplied=advanceNativeChatEdit(undone.elements,undone.action,'draft');
  expect(reapplied.elements.filter(e=>!e.isDeleted).map(e=>e.id)).toEqual(elements.map(e=>e.id));
});
it('supports deletion of multiple elements and the last element without accepting an empty fresh drawing',async()=>{
 const a={id:'a',type:'rectangle',x:0,y:0,width:80,height:50};
 const b={...a,id:'b',x:120};
 const d=new NativeDesign([a,b],['a','b']);d.accept({type:'remove',ids:['a','b']});d.accept({type:'finish',title:'Empty'});
 expect(await new NativeSceneConverter(d,'remove selected nodes').render(true)).toEqual([]);
 const last=new NativeDesign([a],['a']);last.accept({type:'remove',ids:['a']});last.accept({type:'finish',title:'Empty'});
 expect(last.ids().size).toBe(0);
 expect(()=>new NativeDesign().accept({type:'finish',title:'Empty'})).toThrow();
});

it('cleans frame membership but does not delete an unselected frame member',async()=>{
  const frame={id:'frame',type:'frame',x:0,y:0,width:300,height:200,children:['box']};
  const box={id:'box',type:'rectangle',x:20,y:20,width:100,height:60,frameId:'frame'};
  const before=[frame,box],d=new NativeDesign(before,['frame']);
  d.accept({type:'remove',ids:['frame']});d.accept({type:'finish',title:'Ungroup frame'});
  const rendered=await new NativeSceneConverter(d).render(true);
  expect(rendered).toHaveLength(1);expect(rendered[0]).toMatchObject({...box,frameId:null});
  const plan=planEdits(before,rendered,['frame']);
  expect(plan.select(plan.defaults).elements).toEqual(rendered);
});
it('cannot delete an unrelated node even in a batch with dependent arrows',()=>{
  const a={id:'a',type:'rectangle',x:0,y:0,width:100,height:60};
  const b={...a,id:'b',x:200};
  const edge={id:'e',type:'arrow',x:100,y:20,points:[[0,0],[100,0]],startBinding:{elementId:'a'},endBinding:{elementId:'b'}};
  const d=new NativeDesign([a,b,edge],['a']);
  expect(()=>d.accept({type:'remove',ids:['e','a','b']})).toThrow();
  expect(d.removed.size).toBe(0);
  expect(()=>d.accept({type:'remove',ids:['e','a']})).not.toThrow();
  d.accept({type:'finish',title:'Delete A'});
  expect([...d.ids()]).toEqual(['b']);
});
it('includes the side caption following an AI-moved existing connector in the undo candidate',async()=>{
 const a={id:'a',type:'rectangle',x:100,y:0,width:200,height:80,boundElements:[{id:'edge',type:'arrow'}]};
 const b={...a,id:'b',y:180};
 const edge={id:'edge',type:'arrow',x:200,y:81,width:0,height:98,points:[[0,0],[0,98]],startBinding:{elementId:'a'},endBinding:{elementId:'b'}};
 const caption={id:'caption',type:'text',containerId:null,x:72,y:120,width:110,height:20,text:'request',fontSize:14,
  customData:{autoFlowConnectorCaption:{arrowId:'edge',captionId:'caption'}}};
 const before=[a,b,edge,caption],design=new NativeDesign(before,['a']);
 design.accept(recordSchema.parse({type:'upsert',elements:[{id:'a',type:'rectangle',x:150,y:0,width:200,height:80}]}));
 design.accept({type:'finish',title:'move'});
 const candidate=await new NativeSceneConverter(design,'move selected node').render(true);
 const after=planEdits(before,candidate).select(planEdits(before,candidate).defaults).elements;
 const action=createNativeChatEdit(before,after,'d');
 expect(action.changes.some(c=>c.id==='caption')).toBe(true);
 expect(after.find(e=>e.id==='caption')).not.toMatchObject({x:caption.x,y:caption.y});
 const restored=advanceNativeChatEdit(after,action,'d');
 expect(restored.elements.find(e=>e.id==='caption')).toMatchObject({x:caption.x,y:caption.y,text:caption.text});
});
