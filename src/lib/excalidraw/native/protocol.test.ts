import { expect, it } from "vitest";
import { recordSchema } from "./protocol";
import { NativeDesign, type SceneElement } from "./design";
import { readSse } from "./sse";

const card = { id: "card", type: "rectangle" as const, x: 20, y: 20, width: 180, height: 100 };
it("rejects invalid geometry and unknown executable fields", () => {
  expect(recordSchema.safeParse({ type: "upsert", elements: [{ ...card, width: -3 }] }).success).toBe(false);
  expect(recordSchema.safeParse({ type: "upsert", elements: [{ ...card, svg: "<svg/>" }] }).success).toBe(false);
});
it("waits for future arrow endpoints but fails final dangling references", () => {
  const design = new NativeDesign();
  const arrow = { id: "arrow", type: "arrow" as const, x: 200, y: 50, width: 80, height: 0, start: { id: "card" }, end: { id: "next" } };
  design.accept({ type: "upsert", elements: [arrow, card] });
  expect(design.ready(arrow)).toBe(false);
  expect(() => design.accept({ type: "finish", title: "图" })).toThrow("无效引用");
  const valid = new NativeDesign();
  valid.accept({ type: "upsert", elements: [arrow, card, { ...card, id: "next", x: 300 }] });
  expect(valid.ready(arrow)).toBe(true);
  expect(() => valid.accept({ type: "finish", title: "图" })).not.toThrow();
});
it("protects selection and preserves the untouched scene without semantic reconstruction", () => {
  const untouched = { ...card, id: "untouched", x: 700, groupIds: ["hand-moved"] };
  const design = new NativeDesign([card, untouched] as SceneElement[], ["card"]);
  design.accept({ type: "upsert", elements: [{ ...card, backgroundColor: "#fff" }] });
  expect(design.base.get("untouched")).toEqual(untouched);
  expect(() => design.accept({ type: "remove", ids: ["untouched"] })).toThrow("选区外");
});
it("rejects duplicate IDs and removes connectors that would otherwise become orphaned", () => {
  const design = new NativeDesign();
  expect(() => design.accept({ type: "upsert", elements: [card, card] })).toThrow("重复");
  const edited = new NativeDesign([card, { id: "edge", type: "arrow", startBinding: { elementId: "card" } }] as SceneElement[]);
  edited.accept({ type: "remove", ids: ["card"] });
  expect(() => edited.accept({ type: "finish", title: "图" })).not.toThrow();
  expect(edited.ids().size).toBe(0);
});
it("assembles SSE across UTF-8 and CRLF boundaries and cancels the underlying reader", async () => {
  const bytes = new TextEncoder().encode('data: {"text":"中文"}\r\n\r\ndata: [DONE]\n\n');
  let index = 0;
  const stream = new ReadableStream<Uint8Array>({ pull(controller) {
    if (index === bytes.length) controller.close(); else controller.enqueue(bytes.slice(index, ++index));
  } });
  const frames: string[] = [];
  for await (const data of readSse(stream)) frames.push(data);
  expect(frames).toEqual(['{"text":"中文"}', '[DONE]']);
});
it("rejects unbindable endpoints, invalid frames and generated label ID collisions", () => {
  const make = (elements: unknown[]) => {
    const design = new NativeDesign();
    design.accept(recordSchema.parse({ type: "upsert", elements }));
    return () => design.accept({ type: "finish", title: "图" });
  };
  expect(make([card, { id: "edge", type: "arrow", x: 0, y: 0, width: 10, end: { id: "edge" } }])).toThrow("不可绑定");
  expect(make([card, { ...card, id: "child", frameId: "card" }])).toThrow("frameId");
  expect(make([{ ...card, label: { text: "标题" } }, { id: "card__label", type: "text", x: 0, y: 0, text: "独立文字" }])).toThrow("冲突");
  expect(make([{ ...card, type: "frame", children: ["card"] }])).toThrow("自身引用");
});

it("compiles visual roles once and keeps authored overrides", () => {
  const record = recordSchema.parse({type:"upsert",elements:[
    {...card,emphasis:"focus",label:{text:"API"},strokeColor:"#111111"},
    {id:"link",type:"arrow",emphasis:"support",connection:{start:{id:"card"},end:{id:"db"}}},
  ]});
  expect(record).toMatchObject({elements:[
    {strokeColor:"#111111",backgroundColor:"#e1ecff",label:{text:"API",strokeColor:"#123b88"}},
    {strokeWidth:1.25,strokeColor:"#697e94"},
  ]});
  expect(recordSchema.parse(record)).toEqual(record);
  expect(JSON.stringify(record)).not.toContain("emphasis");
});
