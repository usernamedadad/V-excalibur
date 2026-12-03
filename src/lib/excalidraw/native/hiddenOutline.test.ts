import { expect, it } from "vitest";
import { NativeSceneDecoder } from "./sceneStream";
import { normalizeSkeleton } from "./normalizeSkeleton";
import { recordSchema, type NativeRecord } from "./protocol";

it("keeps fills, labels and relations while normalizing absent outlines throughout streaming and EOF validation", () => {
  const elements = [
    { id: "card", type: "rectangle", x: 0, y: 0, width: 180, height: 90, backgroundColor: "#e7f5ff",
      fillStyle: "solid", strokeStyle: "none", strokeColor: "#1971c2", label: { text: "原有文字" } },
    { id: "oval", type: "ellipse", x: 260, y: 0, width: 180, height: 90, backgroundColor: "#ebfbee",
      fillStyle: "hachure", opacity: 30, strokeStyle: "none", label: { text: "独立颜色", strokeColor: "#862e9c" } },
    { id: "diamond", type: "diamond", x: 520, y: 0, width: 180, height: 140, backgroundColor: "#fff3bf",
      fillStyle: "cross-hatch", strokeStyle: "none", label: { text: "默认文字" } },
    { id: "edge", type: "arrow", x: 180, y: 45, points: [[0, 0], [80, 0]], start: { id: "card" }, end: { id: "oval" } },
  ];
  const original = structuredClone(elements);
  const decoder = new NativeSceneDecoder(true), records: NativeRecord[] = [];
  for (const char of JSON.stringify({ action: "create", note: "样式兼容", title: "无边框", elements })) records.push(...decoder.feed(char));
  records.push(...decoder.feed("", true));
  const output = records.map(record => recordSchema.parse(record)).flatMap(record => record.type === "upsert" ? record.elements : []);
  expect(output[0]).toEqual({ ...elements[0], strokeStyle: "solid", strokeColor: "transparent", label: { text: "原有文字", strokeColor: "#1971c2" } });
  expect(output[1]).toEqual({ ...elements[1], strokeStyle: "solid", strokeColor: "transparent" });
  expect(output[2]).toEqual({ ...elements[2], strokeStyle: "solid", strokeColor: "transparent", label: { text: "默认文字", strokeColor: "#1e1e1e" } });
  expect(output[3]).toEqual(elements[3]);
  expect(records.at(-1)?.type).toBe("finish");
  expect(elements).toEqual(original);
  expect(normalizeSkeleton(output[0])).toEqual(output[0]);
});

it("does not conceal text, rewrite connector visibility, or accept unrelated invalid styles and geometry", () => {
  const base = { id: "subject", type: "rectangle", x: 0, y: 0, width: 180, height: 90, strokeStyle: "none" };
  for (const element of [
    { ...base, type: "text", text: "保留文字" },
    { ...base, type: "line", points: [[0, 0], [80, 0]] },
    { ...base, type: "arrow", points: [[0, 0], [80, 0]] },
    { ...base, type: "frame", children: [] },
    { ...base, strokeStyle: "invalid" }, { ...base, strokeColor: 123 },
    { ...base, width: -1 }, { ...base, unexpected: "not allowed" },
  ]) {
    expect(() => new NativeSceneDecoder().feed(JSON.stringify({ note: "fixture", title: "fixture", elements: [element] }), true)).toThrow();
  }
});
