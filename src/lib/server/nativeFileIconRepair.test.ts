import { expect, it } from 'vitest';
import { nativeFileIconPatches } from './nativeFileIconRepair';
import { pictorialTextIssues } from './nativePictorialText';
import { NativeDesign } from '@/lib/excalidraw/native/design';
import type { NativeSkeleton } from '@/lib/excalidraw/native/protocol';

const icon = (text: string, id = 'file-icon') => ({
  id, type: 'text' as const, text, x: 100, y: 200, width: 40, height: 40, fontSize: 20,
  textAlign: 'center' as const, verticalAlign: 'middle' as const, strokeColor: '#991b1b', opacity: 80,
  groupIds: ['existing-group'],
} satisfies NativeSkeleton);

it.each(['📄', '🖼️', '📊'])('replaces the standalone %s with a referenced, editable native group', text => {
  const source = icon(text), original = structuredClone(source);
  const patches = nativeFileIconPatches([source], [], '画文件上传组件');
  const root = patches[0];
  expect(root).toMatchObject({ id: source.id, type: 'rectangle', x: 110, y: 210, width: 20, height: 20,
    strokeColor: '#991b1b', opacity: 80 });
  expect(root.children).toBeUndefined();
  expect(root.groupIds?.slice(1)).toEqual(source.groupIds);
  expect(patches.every(element => element.groupIds?.[0] === root.groupIds?.[0])).toBe(true);
  expect(pictorialTextIssues(patches, [], '画文件上传组件')).toEqual([]);
  const design = new NativeDesign();
  design.accept({ type: 'upsert', elements: patches });
  expect(() => design.accept({ type: 'finish', title: '文件图标' })).not.toThrow();
  expect(source).toEqual(original);
});

it('preserves owned, verbatim, mixed business text and unrelated pictographs', () => {
  const owned = icon('📄');
  expect(nativeFileIconPatches([{ ...owned, x: 300 }], [owned], '移动图标')).toEqual([]);
  expect(nativeFileIconPatches([icon('📄')], [], '逐字保留这个字符：📄')).toEqual([]);
  expect(nativeFileIconPatches([icon('📄 report.pdf'), icon('💰', 'budget')], [], '画图')).toEqual([]);
});

it('does not change text-only content slots or animated/rotated artwork', () => {
  const element = icon('📄');
  const parent = { id: 'card', type: 'rectangle', contentSlots: { title: element.id } };
  expect(nativeFileIconPatches([element], [parent], '画卡片')).toEqual([]);
  expect(nativeFileIconPatches([{ ...element, angle: 0.5 }], [], '画卡片')).toEqual([]);
});

it('leaves declared layout members and persisted bound labels unchanged', () => {
  const element = icon('📄');
  for (const parent of [
    { id: 'card', type: 'rectangle', contentSlots: { artwork: [element.id] } },
    { id: 'region', type: 'rectangle', children: [element.id] },
    { id: 'frame', type: 'frame', children: [element.id] },
    { id: 'host', type: 'rectangle', boundElements: [{ id: element.id, type: 'text' }] },
  ]) expect(nativeFileIconPatches([element], [parent], '画图')).toEqual([]);
  const original = { ...element, text: '普通标题', containerId: 'host' };
  expect(nativeFileIconPatches([element], [original], '更新文字')).toEqual([]);
});

it('accounts for the implicit bound labels counted by NativeDesign', () => {
  const rows: NativeSkeleton[] = Array.from({ length: 1997 }, (_, index) => ({
    id: `shape-${index}`, type: 'rectangle', x: 0, y: 0, width: 100, height: 50,
  }));
  rows[0].label = { text: '自动绑定标签' };
  rows.push(icon('🖼️'));
  const design = new NativeDesign();
  for (let offset = 0; offset < rows.length; offset += 150)
    design.accept({ type: 'upsert', elements: rows.slice(offset, offset + 150) });
  design.accept({ type: 'finish', title: '上限' });
  expect(design.ids().size).toBe(1999);
  expect(nativeFileIconPatches(rows, [], '画图', design.ids())).toEqual([]);
});

it('keeps references stable and allocates bounded IDs without replacing existing objects', () => {
  const source = icon('📄', 'x'.repeat(120));
  const first = nativeFileIconPatches([source], [], '画图');
  const collision = { ...first[1], type: 'rectangle', width: 10, height: 10 };
  const result = nativeFileIconPatches([source], [collision], '画图');
  expect(result[0].id).toBe(source.id);
  expect(result.slice(1).every(element => element.id !== collision.id && element.id.length <= 120)).toBe(true);
  expect(new Set(result.map(element => element.id)).size).toBe(result.length);
});
