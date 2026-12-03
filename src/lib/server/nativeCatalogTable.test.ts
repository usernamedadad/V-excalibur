import { expect, it } from "vitest";
import { nativeLibraryContext } from "./nativeLibraryContext";

it("retains exact dimensions, row order, special names and absent versus empty aliases", () => {
  const items = [
    { libraryItemId: "small", name: '双引号"与换行\n素材', width: 1.4016848141091032, height: 999.123456789 },
    { libraryItemId: "empty", name: "No aliases", width: 100, height: 80, aliases: [] },
    { libraryItemId: "named", name: "图标", width: 100.1, height: 80.2, aliases: ["alternative", "别名"] },
  ];
  const original = structuredClone(items);
  expect(nativeLibraryContext(items)).toEqual({
    columns: ['libraryItemId', 'name', 'width', 'height', 'aliases'],
    rows: items.map(item => [item.libraryItemId, item.name, item.width, item.height, item.aliases ?? null]),
  });
  expect(nativeLibraryContext([])).toEqual([]);
  expect(items).toEqual(original);
});
