import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { LibraryItems } from "@excalidraw/excalidraw/types";
import { workspace } from "../../local/database";
import { localLibrary,archivedBuiltin } from "./load";
import { libraryMetadataSchema, metadataTerms, parseLibraryMetadata, type LibraryMetadata } from "./metadata";
import { nativeLibraryBounds, selectLibraryCandidates } from "./candidates";
import { measuredLibraryBounds } from "./measuredBounds";
import { describeLibraryStyle } from './visualStyle';
import {visibleBuiltin,prepareBuiltinItem} from './builtinSelection';
import {withLibraryOwnership} from './ownership';

let writeQueue: Promise<unknown> = Promise.resolve();
function queueLibraryWrite<T>(write: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(write);
  writeQueue = result.catch(() => {});
  return result;
}

export async function readLibraryMetadata() {
  return parseLibraryMetadata((await workspace.settings.get("library-metadata"))?.value);
}
export async function availableLibraryItems(prompt: string, scene: readonly Record<string, unknown>[] = [], options:{catalogue?:boolean}={}) {
  const items = [...await localLibrary({includeRetired:true})];
  const retained = scene.flatMap(element => {
    const data = element.customData as { autoFlowLibrary?: { libraryItemId?: unknown } } | undefined;
    return typeof data?.autoFlowLibrary?.libraryItemId === 'string' ? [data.autoFlowLibrary.libraryItemId] : [];
  });
  const present=new Set(items.map(item=>item.id));
  for(const id of new Set(retained)) {
    if(present.has(id))continue;
    const archived=await archivedBuiltin(id);
    if(archived)items.push(prepareBuiltinItem(archived));
  }
  // Discovery receives the enabled catalogue; legacy callers can still request
  // scoped hints. Existing archived instances remain available without reviving a pack.
  const candidates = selectLibraryCandidates([...items], await readLibraryMetadata(), prompt, retained,
    {catalogue:options.catalogue===true});
  if (!candidates.length) return candidates;
  const { getCommonBounds } = await import("@excalidraw/excalidraw");
  const sources = new Map(items.map(item => [item.id, item]));
  return candidates.map(candidate => {
    const elements = sources.get(candidate.libraryItemId)!.elements as ExcalidrawElement[];
    const [left, top, right, bottom] = measuredLibraryBounds(elements, getCommonBounds);
    return { ...candidate, width: right - left, height: bottom - top,
      visualStyle: describeLibraryStyle(candidate.libraryItemId, elements as unknown as Record<string, unknown>[]) };
  });
}
async function writeMetadata(id: string, value: LibraryMetadata) {
  const all = await readLibraryMetadata();
  if (value.preferred) {
    const terms = metadataTerms(value);
    Object.entries(all).forEach(([key, other]) => {
      if (key !== id && other.preferred && metadataTerms(other).some(term => terms.includes(term))) all[key] = { ...other, preferred: false };
    });
  }
  all[id] = value;
  await workspace.settings.put({ id: "library-metadata", value: all });
}
export async function nameLibraryItem(id: string, input: Omit<LibraryMetadata, "updatedAt">) {
  const value = libraryMetadataSchema.parse({ ...input, updatedAt: Date.now() });
  await queueLibraryWrite(() => workspace.transaction("rw", workspace.libraryItems, workspace.settings, async () => {
    const item = await workspace.libraryItems.get(id);
    if (!item) throw new Error("素材已删除，请重新选择");
    if (!Array.isArray(item.elements) || !nativeLibraryBounds(item.elements)) throw new Error("此素材不是有效的原生图形，暂不能供 AI 使用");
    await writeMetadata(id, value);
    await workspace.libraryItems.update(id, { name: value.name });
  }));
}
export function selectedLibraryElements(elements: readonly ExcalidrawElement[], selected: Record<string, boolean>) {
  const ids = new Set(Object.keys(selected).filter(id => selected[id]));
  elements.forEach(element => {
    if (element.type === "text" && element.containerId && ids.has(element.containerId)) ids.add(element.id);
    if (element.frameId && ids.has(element.frameId)) ids.add(element.id);
  });
  return elements.filter(element => ids.has(element.id) && !element.isDeleted && element.type !== "frame");
}
export async function savePersonalLibraryItem(elements: readonly ExcalidrawElement[], input: Omit<LibraryMetadata, "updatedAt">) {
  const value = libraryMetadataSchema.parse({ ...input, updatedAt: Date.now() });
  if (!nativeLibraryBounds(elements as unknown as Record<string, unknown>[])) throw new Error("请选择有尺寸的原生图形；图片暂不支持作为 AI 素材");
  const id = `personal-${crypto.randomUUID()}`;
  await queueLibraryWrite(() => workspace.transaction("rw", workspace.libraryItems, workspace.settings, async () => {
    await workspace.libraryItems.add({ id, name: value.name, elements: structuredClone(elements), status: "unpublished", created: Date.now() });
    await writeMetadata(id, value);
    await workspace.settings.put({ id: "library-initialized", value: true });
  }));
  return id;
}

/** SDK callbacks replace geometry; metadata lives separately and survives restoreLibraryItems. */
export async function persistLibraryItems(items: LibraryItems, options?:{previousIds?:readonly string[];previousItems?:LibraryItems}) {
  const copy = structuredClone(items);
  await queueLibraryWrite(() => workspace.transaction("rw", workspace.libraryItems, workspace.settings, async () => {
    const metadata = await readLibraryMetadata();
    const visible=new Set(copy.map(item=>item.id));
    const previousIds=options?.previousIds??options?.previousItems?.map(item=>item.id)??(await workspace.libraryItems.toArray())
      .filter(item=>visibleBuiltin(item.id,!!metadata[item.id]?.preferred)).map(item=>item.id);
    await workspace.libraryItems.bulkDelete(previousIds.filter(id=>!visible.has(id)));
    const before=new Map(options?.previousItems?.map(item=>[item.id,JSON.stringify(item)]));
    const changed=options?.previousItems?copy.filter(item=>before.get(item.id)!==JSON.stringify(item)):copy;
    await workspace.libraryItems.bulkPut(changed.map(item => withLibraryOwnership({ ...item, ...(metadata[item.id] ? { name: metadata[item.id].name } : {}) })));
    await workspace.settings.put({ id: "library-initialized", value: true });
  }));
}

/** Each canvas compares against its last successful write. A failed transaction
 * must not advance that baseline or the next save would skip the missing delta. */
export function createLibraryPersistence(initial:LibraryItems) {
  let previous=structuredClone(initial),pending:Promise<void>=Promise.resolve();
  return (items:LibraryItems)=>{
    const snapshot=structuredClone(items);
    const result=pending.then(async()=>{
      await persistLibraryItems(snapshot,{previousItems:previous});previous=snapshot;
    });
    pending=result.catch(()=>{});return result;
  };
}
