import { expect, it } from "vitest";
import { insertLibraryParts } from "./libraryOrder";

const shape = (id: string) => ({ id, type: "rectangle", x: 0, y: 0, width: 100, height: 100 });
const part = (id: string, instanceId: string) => ({ ...shape(id), customData: { autoFlowLibrary: { instanceId } } });

it("preserves intentional foreground and background around repeated native icons", () => {
  const elements = [shape("background"), shape("back-icon"), shape("cover"), shape("front-icon"), shape("title")];
  const parts = [part("back-stroke", "back-icon"), part("back-text", "back-icon"), part("front-stroke", "front-icon")];
  const before = structuredClone({ elements, parts });
  expect(insertLibraryParts(elements, parts).map(element => element.id)).toEqual([
    "background", "back-icon", "back-stroke", "back-text", "cover", "front-icon", "front-stroke", "title",
  ]);
  expect({ elements, parts }).toEqual(before);
});

it("leaves existing exploded instances intact and never drops artwork without a new anchor", () => {
  const elements = [shape("old-anchor"), part("old-stroke", "old-anchor"), shape("new-anchor")];
  const orphan = part("retained-artwork", "missing-anchor");
  expect(insertLibraryParts(elements, [part("new-stroke", "new-anchor"), orphan]).map(element => element.id))
    .toEqual(["old-anchor", "old-stroke", "new-anchor", "new-stroke", "retained-artwork"]);
  expect(insertLibraryParts(elements, [])).toBe(elements);
});
