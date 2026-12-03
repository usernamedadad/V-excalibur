import "fake-indexeddb/auto";
import { beforeEach, expect, it, vi } from "vitest";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { LibraryItems } from "@excalidraw/excalidraw/types";
import { workspace } from "../../local/database";
import {createLibraryPersistence} from './personal';
import { libraryCatalog } from "./catalog";
import { availableLibraryItems, nameLibraryItem, persistLibraryItems, readLibraryMetadata, savePersonalLibraryItem, selectedLibraryElements } from "./personal";
import { selectLibraryCandidates } from "./candidates";
import { exportWorkspace, importWorkspace } from "../../local/backup";
import { NativeDesign } from "../native/design";
import { recordSchema } from "../native/protocol";

// These tests exercise metadata/preference ownership, not the SDK's rendering geometry.
vi.mock("@excalidraw/excalidraw", () => ({ getCommonBounds: (elements: ExcalidrawElement[]) => [
  Math.min(...elements.map(item => item.x)), Math.min(...elements.map(item => item.y)),
  Math.max(...elements.map(item => item.x + item.width)), Math.max(...elements.map(item => item.y + item.height)),
] }));

const geometry = [{ id: "drawn", type: "rectangle", x: 10, y: 20, width: 80, height: 40,
  groupIds: [], boundElements: null, isDeleted: false }] as unknown as ExcalidrawElement[];
const builtinId = "lib-logos-4"; // Docker, named outside its native geometry.
beforeEach(async () => {
  await workspace.libraryItems.clear(); await workspace.settings.clear();
  await workspace.settings.put({ id: "library-initialized", value: true });
  await workspace.settings.put({ id: "library-seed-version", value: Math.max(...libraryCatalog.packs.map(pack => pack.seedVersion)) });
  await workspace.libraryItems.add({ id: builtinId, elements: geometry, status: "unpublished", created: 1 });
});

it("names a text-free drawing locally and offers it to AI without a recognition call", async () => {
  const network = vi.spyOn(globalThis, "fetch");
  const id = await savePersonalLibraryItem(geometry, { name: "Docker", aliases: ["容器平台"], preferred: true });
  expect(await availableLibraryItems("画一个 Docker 环境图")).toEqual([
    { libraryItemId: id, name: "Docker", aliases: ["容器平台"], width: 80, height: 40,
      visualStyle: 'personal; outline; 1 strokes/shapes; colours unspecified; no text; preserve original artwork' },
  ]);
  expect(network).not.toHaveBeenCalled(); network.mockRestore();
});

it("restores the built-in default when priority is switched off", async () => {
  const id = await savePersonalLibraryItem(geometry, { name: "Docker", aliases: [], preferred: true });
  await nameLibraryItem(id, { name: "Docker", aliases: [], preferred: false });
  expect((await availableLibraryItems("Docker"))[0].libraryItemId).toBe(builtinId);
});

it("falls back after a preferred personal asset is deleted", async () => {
  const id = await savePersonalLibraryItem(geometry, { name: "Docker", aliases: [], preferred: true });
  await workspace.libraryItems.delete(id);
  expect((await availableLibraryItems("Docker"))[0].libraryItemId).toBe(builtinId);
});

it("uses aliases to override a built-in and replaces the earlier personal preference atomically", async () => {
  const first = await savePersonalLibraryItem(geometry, { name: "我的容器", aliases: ["Docker"], preferred: true });
  const second = await savePersonalLibraryItem(geometry, { name: "Docker", aliases: [], preferred: true });
  expect((await readLibraryMetadata())[first].preferred).toBe(false);
  expect((await availableLibraryItems("容器架构"))[0].libraryItemId).toBe(second);
});

it("survives SDK geometry updates, reload and a workspace backup", async () => {
  const id = await savePersonalLibraryItem(geometry, { name: "VSCode", aliases: ["Visual Studio Code"], preferred: true });
  // The SDK strips unknown metadata fields; name/priority are persisted separately.
  await persistLibraryItems([{ id, elements: geometry, status: "unpublished", created: 1 }] as LibraryItems);
  const backup = await exportWorkspace();
  await workspace.libraryItems.clear(); await workspace.settings.clear();
  await importWorkspace(JSON.stringify(backup));
  expect((await availableLibraryItems("编程工具"))[0]).toMatchObject({ libraryItemId: id, name: "VSCode" });
  expect((await readLibraryMetadata())[id]).toMatchObject({ aliases: ["Visual Studio Code"], preferred: true });
});

it('keeps SDK imports and personal selections separate through saves and backup restore', async () => {
  const personal = await savePersonalLibraryItem(geometry, {name:'个人图形',aliases:[],preferred:true});
  await persistLibraryItems([
    {id:builtinId,elements:geometry,status:'unpublished',created:1},
    {id:'external-library',name:'External asset',elements:geometry,status:'published',created:2},
    {id:personal,elements:geometry,status:'unpublished',created:3},
  ] as LibraryItems);
  expect((await workspace.libraryItems.get(builtinId))?.status).toBe('published');
  const backup=await exportWorkspace();
  await workspace.libraryItems.clear();await workspace.settings.clear();
  await importWorkspace(JSON.stringify(backup));
  expect((await workspace.libraryItems.get('external-library'))?.status).toBe('published');
  expect((await workspace.libraryItems.get(personal))?.status).toBe('unpublished');
  expect((await readLibraryMetadata())[personal]).toMatchObject({name:'个人图形',preferred:true});
});

it('keeps additions from another canvas or backup when saving an older SDK snapshot',async()=>{
  const initial=[{id:builtinId,elements:geometry,status:'published',created:1}] as LibraryItems;
  const personal=await savePersonalLibraryItem(geometry,{name:'另一个画布保存',aliases:[],preferred:true});
  await workspace.libraryItems.add({id:'backup-added',elements:geometry,status:'unpublished',created:2});
  await persistLibraryItems([...initial,{id:'canvas-b',elements:geometry,status:'unpublished',created:3}],{previousItems:initial});
  expect(await workspace.libraryItems.get(personal)).toBeTruthy();
  expect(await workspace.libraryItems.get('backup-added')).toBeTruthy();
  await persistLibraryItems(initial,{previousIds:[builtinId,'canvas-b']});
  expect(await workspace.libraryItems.get('canvas-b')).toBeUndefined();
  expect(await workspace.libraryItems.get(personal)).toBeTruthy();
});

it('does not resurrect a concurrently removed item from an unchanged SDK snapshot',async()=>{
  const stale=[{id:'removed-in-other-canvas',elements:geometry,status:'unpublished',created:1}] as LibraryItems;
  await persistLibraryItems([...stale,{id:'new-item',elements:geometry,status:'unpublished',created:2}],{previousItems:stale});
  expect(await workspace.libraryItems.get('removed-in-other-canvas')).toBeUndefined();
  expect(await workspace.libraryItems.get('new-item')).toBeTruthy();
});

it('retries a failed delta on the next SDK save rather than losing its additions',async()=>{
  const write=createLibraryPersistence([]);
  const first=[{id:'retry-first',elements:geometry,status:'unpublished',created:1}] as LibraryItems;
  const fail=vi.spyOn(workspace.libraryItems,'bulkPut').mockRejectedValueOnce(new Error('Temporary storage failure'));
  await expect(write(first)).rejects.toThrow('Temporary storage failure');
  fail.mockRestore();
  await write([...first,{id:'retry-second',elements:geometry,status:'unpublished',created:2}]);
  expect(await workspace.libraryItems.get('retry-first')).toBeTruthy();
  expect(await workspace.libraryItems.get('retry-second')).toBeTruthy();
});

it('normalizes old backup built-ins after the local ownership migration has already run',async()=>{
  const backup=await exportWorkspace();
  backup.libraryItems=[{id:builtinId,status:'unpublished',elements:geometry},{id:'backup-personal',status:'unpublished',elements:geometry}];
  await workspace.libraryItems.delete(builtinId);
  await workspace.settings.put({id:'library-ownership-version',value:1});
  await importWorkspace(JSON.stringify(backup));
  expect((await workspace.libraryItems.get(builtinId))?.status).toBe('published');
  expect((await workspace.libraryItems.get('backup-personal'))?.status).toBe('unpublished');
});

it("includes a selected shape's bound text, without capturing neighbours", () => {
  const text = { ...geometry[0], id: "text", type: "text", containerId: "drawn" } as unknown as ExcalidrawElement;
  expect(selectedLibraryElements([...geometry, text, { ...geometry[0], id: "other" }], { drawn: true }).map(item => item.id)).toEqual(["drawn", "text"]);
});

it("does not expose unnamed, deleted or bitmap assets to AI", async () => {
  await workspace.libraryItems.add({ id: "unknown", elements: geometry });
  await workspace.libraryItems.add({ id: "bitmap", name: "Photo", elements: [{ ...geometry[0], type: "image" }] });
  expect(await availableLibraryItems("Docker 容器图")).toHaveLength(1);
  await workspace.libraryItems.delete(builtinId);
  expect(await availableLibraryItems("Docker 容器图")).toEqual([]);
  await expect(savePersonalLibraryItem([{ ...geometry[0], type: "image" }] as ExcalidrawElement[], { name: "图片", aliases: [], preferred: true })).rejects.toThrow();
});

it("validates personal IDs against the per-request candidates rather than the global catalogue", async () => {
  const id = await savePersonalLibraryItem(geometry, { name: "个人工具", aliases: [], preferred: true });
  const record = recordSchema.parse({ type: "upsert", elements: [{ id: "instance", type: "library", libraryItemId: id, x: 0, y: 0, width: 80, height: 40 }] });
  const design = new NativeDesign([], [], [id]);
  expect(() => design.accept(record)).not.toThrow();
  expect(() => new NativeDesign([], [], []).accept(record)).toThrow("清单之外");
});

it("bounds large lists while keeping explicit aliases and personal preferences", () => {
  const items = Array.from({ length: 520 }, (_, i) => ({ id: `custom-${i}`, name: `tool ${i}`, elements: geometry }));
  const metadata = { "custom-519": { name: "特别工具", aliases: ["Docker"], preferred: true, updatedAt: 1 } };
  const candidates = selectLibraryCandidates(items, metadata, "画一个 Docker 环境图");
  expect(candidates).toHaveLength(500); expect(candidates[0].libraryItemId).toBe("custom-519");
});
it('keeps an existing scene material available during a terse edit without exposing its whole source pack', async () => {
  await workspace.libraryItems.add({ id: 'lib-developer-icons-40', elements: geometry, status: 'unpublished', created: 1 });
  expect((await availableLibraryItems('调整颜色')).some(item => item.libraryItemId === 'lib-developer-icons-40')).toBe(false);
  const scene = [{ customData: { autoFlowLibrary: { libraryItemId: 'lib-developer-icons-40' } } }];
  expect((await availableLibraryItems('调整颜色', scene)).map(item => item.libraryItemId)).toContain('lib-developer-icons-40');
  expect((await workspace.libraryItems.get('lib-developer-icons-40'))?.elements).toEqual(geometry);
});

it('offers the enabled catalogue during edits while keeping unrelated archived material hidden',async()=>{
  const archived='lib-it-4';
  await workspace.libraryItems.add({id:archived,elements:geometry,status:'unpublished',created:1});
  const scene=[{customData:{autoFlowLibrary:{libraryItemId:archived}}}];
  const hidden=await availableLibraryItems('调整颜色',[],{catalogue:true});
  expect(hidden.map(item=>item.libraryItemId)).toContain(builtinId);
  expect(hidden.map(item=>item.libraryItemId)).not.toContain(archived);
  const edit=await availableLibraryItems('加一个图案',scene,{catalogue:true});
  expect(edit.map(item=>item.libraryItemId)).toEqual(expect.arrayContaining([builtinId,archived]));
});
