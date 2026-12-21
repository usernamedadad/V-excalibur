import { skeletonSchema, type NativeSkeleton } from '@/lib/excalidraw/native/protocol';
import { expandGroupMembership } from '@/lib/excalidraw/native/groupMembership';

type Scene = ReadonlyMap<string, NativeSkeleton>;

function endpoints(e: NativeSkeleton) {
  return e.connection ? [e.connection.start.id, e.connection.end.id] : [e.start?.id, e.end?.id];
}

export function targetsFrame(e: NativeSkeleton, scene: Scene) {
  return (e.type === 'arrow' || e.type === 'line') &&
    endpoints(e).some(id => id && scene.get(id)?.type === 'frame');
}

/** Resolve only explicit ownership on a new canvas. A channel that goes
 * around a frame is not an attachment and keeps the frame native. */
export function framePatches(scene: Scene, ids: ReadonlySet<string>): NativeSkeleton[] {
  if (![...scene.values()].some(e => e.type === 'frame')) return [];
  const expanded = new Map(scene);
  expandGroupMembership(expanded, new Map(), new Set());
  const linked = new Set<string>();
  const owners = new Map<string, string>();
  const members = new Map<string, Set<string>>();
  const add = (parent: string, child: string) => {
    if (scene.get(child)?.type === 'frame') throw new Error('不支持自身引用或嵌套区域框');
    if (owners.has(child) && owners.get(child) !== parent) throw new Error('区域框成员归属冲突：' + child);
    owners.set(child, parent);
    if (!members.has(parent)) members.set(parent, new Set());
    members.get(parent)!.add(child);
  };
  for (const e of expanded.values()) {
    if (e.type === 'frame') for (const child of e.children ?? []) add(e.id, child);
    if (e.frameId && scene.get(e.frameId)?.type === 'frame') add(e.frameId, e.id);
    for (const id of endpoints(e)) if (id && scene.get(id)?.type === 'frame') linked.add(id);
  }

  // Expanded card parts and library instances must move with the same frame.
  for (const e of expanded.values()) {
    const owner = owners.get(e.id);
    if (owner && e.contentSlots) for (const part of e.children ?? []) add(owner, part);
  }
  const reserved = new Set([...ids, ...owners.keys()]);
  const patches: NativeSkeleton[] = [];
  for (const e of scene.values()) {
    if (e.type !== 'frame') {
      const owner = owners.get(e.id);
      if (owner && linked.has(owner)) {
        if (e.frameId === owner) patches.push({ ...e, frameId: null });
      } else if (owner && !e.frameId) patches.push({ ...e, frameId: owner });
      continue;
    }
    const children = [...(members.get(e.id) ?? [])];
    if (!linked.has(e.id)) {
      if (children.some(id => !e.children?.includes(id))) patches.push(skeletonSchema.parse({ ...e, children }));
      continue;
    }
    // Excalidraw cannot bind to Frame. Preserve its ID and authored bounds
    // as an editable region, with the native frame name as a separate heading.
    if (e.angle) throw new Error('连线不能绑定旋转的区域框：' + e.id);
    if (e.name?.trim() && !e.label) {
      let n = 0, id: string;
      do { id = e.id.slice(0, 95) + '__frameHeading' + n++; } while (reserved.has(id));
      reserved.add(id);
      patches.push(skeletonSchema.parse({ id, type: 'text', text: e.name,
        x: e.x + 18, y: e.y + 10, fontSize: 20, groupIds: e.groupIds }));
      children.push(id);
    }
    patches.push(skeletonSchema.parse({ emphasis: 'boundary', ...e, type: 'rectangle', children }));
  }
  return patches;
}
