import { describe, expect, it } from "vitest";
import { NativeSceneDecoder } from "./sceneStream";
import { skeletonSchema,recordSchema } from "./protocol";

const scene = (fontSize: unknown) => JSON.stringify({ note: "字号校验", title: "图", elements: [
  { id: "text", type: "text", x: 10, y: 10, text: "保留说明", fontSize },
  { id: "card", type: "rectangle", x: 50, y: 50, width: 100, height: 100, label: { text: "保留标签", fontSize } },
] });

describe("generated native font sizes", () => {
  it('preserves validated composition artwork typography through another record parse',()=>{
    const record=recordSchema.parse({type:'upsert',elements:[{id:'art-browser-2',type:'text',x:12,y:12,
      text:'API',fontSize:8,groupIds:['nc-subject-browser']}]});
    expect(record.type==='upsert'&&record.elements[0].fontSize).toBe(8);
    expect(skeletonSchema.parse({id:'body',type:'text',x:0,y:0,text:'正文',fontSize:8}).fontSize).toBe(12);
  });
  it("normalizes small text and labels consistently in progressive and final validation", () => {
    const decoder = new NativeSceneDecoder();
    const json = scene(10);
    const records = [...decoder.feed(json.slice(0, -1)), ...decoder.feed("}", true)];
    const elements = records.flatMap(record => record.type === "upsert" ? record.elements : []);
    expect(elements[0]).toMatchObject({ text: "保留说明", x: 10, y: 10, fontSize: 12 });
    expect(elements[1].label).toMatchObject({ text: "保留标签", fontSize: 12 });
    expect(records.at(-1)?.type).toBe("finish");
  });
  it.each([97, 100, 160, 512])("preserves display text and label size %s in streamed records", size => {
    const decoder = new NativeSceneDecoder();
    const json = scene(size);
    const records = [...decoder.feed(json.slice(0, -1)), ...decoder.feed("}", true)];
    const elements = records.flatMap(record => record.type === "upsert" ? record.elements : []);
    expect(elements[0]).toMatchObject({ fontSize: size });
    expect(elements[1].label).toMatchObject({ fontSize: size });
    expect(records.at(-1)?.type).toBe("finish");
  });
  it.each([0, -2, 513, 1e9, "10"])("still rejects illegal font size %s", size => {
    expect(() => new NativeSceneDecoder().feed(scene(size), true)).toThrow("模型元素格式无效");
  });
  it.each([NaN, Infinity, -Infinity])("rejects nonfinite sizes for free text and labels: %s", size => {
    expect(skeletonSchema.safeParse({ id: "t", type: "text", x: 0, y: 0, text: "?", fontSize: size }).success).toBe(false);
    expect(skeletonSchema.safeParse({ id: "r", type: "rectangle", x: 0, y: 0, width: 100, height: 100,
      label: { text: "?", fontSize: size } }).success).toBe(false);
  });
});
