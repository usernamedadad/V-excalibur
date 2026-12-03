import { expect, it } from "vitest";
import type { SceneElement } from "../native/design";
import { placeLibraryCaptions } from "./captionPlacement";
import { inspectNativeReadability } from "../native/inspection";

const data = { autoFlowLibrary: { instanceId: "users", libraryItemId: "personal-users" } };
const icon: SceneElement[] = [
  { id: "users", type: "rectangle", x: 10, y: 10, width: 100, height: 110, strokeColor: "transparent", backgroundColor: "transparent", customData: data },
  { id: "body", type: "ellipse", x: 20, y: 20, width: 60, height: 60, customData: data },
  { id: "embedded", type: "text", x: 20, y: 85, width: 60, height: 20, text: "Users", customData: data },
];
const caption: SceneElement = { id: "caption", type: "text", x: 10, y: 90, width: 80, height: 20, text: "PC 用户", fontSize: 20, groupIds: ["clients"] };
const region: SceneElement = { id: "region", type: "rectangle", x: 0, y: 0, width: 300, height: 180 };
const editable = new Set(["caption"]);

it("keeps both original and subject text, placing a new caption below the full native artwork", () => {
  const source = [region, ...icon, caption];
  const result = placeLibraryCaptions(source, editable);
  expect(result.at(-1)).toMatchObject({ id: "caption", text: "PC 用户", x: 10, y: 111, groupIds: ["clients"] });
  expect(result.slice(0, -1)).toEqual(source.slice(0, -1));
  expect(caption.y).toBe(90);
  expect(inspectNativeReadability(result).filter(issue => issue.kind === "text-overlap")).toHaveLength(0);
});
it("uses available side space when another caption or a connector blocks the space below", () => {
  const blocker = { id: "note", type: "text", x: 10, y: 111, width: 80, height: 20, text: "说明" };
  const arrow = { id: "edge", type: "arrow", x: 50, y: 105, points: [[0, 0], [0, 70]], startBinding: { elementId: "users" } };
  for (const obstacle of [blocker, arrow]) {
    const result = placeLibraryCaptions([region, ...icon, caption, obstacle], editable);
    expect(result.find(element => element.id === "caption")).not.toEqual(caption);
    expect(inspectNativeReadability(result)).toHaveLength(0);
    expect(result.at(-1)).toEqual(obstacle);
  }
});
it("does not push captions beyond their existing region when no local position is free", () => {
  const small = { ...region, width: 100, height: 115 };
  const source = [small, ...icon, caption];
  expect(placeLibraryCaptions(source, editable)).toEqual(source);
  expect(inspectNativeReadability(source).some(issue => issue.kind === "text-overlap")).toBe(true);
});
it("preserves untouched, locked and bound text, and captions that already have space", () => {
  for (const text of [caption, { ...caption, locked: true }, { ...caption, containerId: "card" }, { ...caption, y: 140 }]) {
    const allowed = text === caption ? new Set<string>() : editable;
    const source = [...icon, text];
    expect(placeLibraryCaptions(source, allowed)).toEqual(source);
  }
});
it("avoids the visible artwork of a text-free icon without moving a clear caption", () => {
  const noLabel = icon.filter(element => element.type !== "text");
  expect(placeLibraryCaptions([...noLabel, caption], editable)).toEqual([...noLabel, caption]);
  const colliding = { ...caption, x: 30, y: 55 };
  const output = placeLibraryCaptions([region, ...noLabel, colliding], editable);
  expect(output.at(-1)).not.toEqual(colliding);
  expect(output.slice(0, -1)).toEqual([region, ...noLabel]);
  expect(output.at(-1)).toMatchObject({ text: "PC 用户", groupIds: ["clients"] });
});
it("does not depend on official catalogue names", () => {
  const custom = icon.map(element => element.id === "embedded" ? { ...element, text: "自绘团队" } : element);
  expect(placeLibraryCaptions([...custom, caption], editable).at(-1)?.y).toBe(111);
});
it("is stable across repeated previews and leaves IDs and metadata intact", () => {
  const source = [region, ...icon, caption];
  const first = placeLibraryCaptions(source, editable);
  expect(placeLibraryCaptions(source, editable)).toEqual(first);
  expect(placeLibraryCaptions(first, editable)).toEqual(first);
  expect(first.map(element => element.id)).toEqual(source.map(element => element.id));
});

it("does not move a caption into a rotated obstacle omitted by axis-only geometry", () => {
  const obstacle = { id: "rotated", type: "rectangle", x: 15, y: 108, width: 60, height: 40, angle: Math.PI / 8 };
  const source = [region, ...icon, caption, obstacle];
  const measured = (element: SceneElement): [number, number, number, number] => element.id === "rotated"
    ? [9.63, 98.04, 80.37, 157.96]
    : [Number(element.x), Number(element.y), Number(element.x) + Number(element.width), Number(element.y) + Number(element.height)];
  expect(placeLibraryCaptions(source, editable).find(element => element.id === "caption")?.y).toBe(111);
  const fixed = placeLibraryCaptions(source, editable, measured);
  expect(fixed.find(element => element.id === "caption")).toMatchObject({ x: 86, y: 90, text: caption.text });
  expect(fixed.at(-1)).toEqual(obstacle);
});

it("finds artwork collisions from negative path bounds without changing the artwork", () => {
  const path = { id: "negative-path", type: "line", x: 110, y: 20, width: 80, height: 80,
    points: [[0, 0], [-80, 80]], customData: data };
  const text: SceneElement = { ...caption, x: 35, y: 75, width: 60 };
  const source = [region, icon[0], path, text];
  const measured = (element: SceneElement): [number, number, number, number] => element.id === path.id
    ? [30, 20, 110, 100]
    : [Number(element.x), Number(element.y), Number(element.x) + Number(element.width), Number(element.y) + Number(element.height)];
  expect(placeLibraryCaptions(source, editable)).toEqual(source);
  const fixed = placeLibraryCaptions(source, editable, measured);
  expect(fixed.at(-1)).toMatchObject({ x: 35, y: 106, text: text.text });
  expect(fixed.slice(0, -1)).toEqual(source.slice(0, -1));
});
