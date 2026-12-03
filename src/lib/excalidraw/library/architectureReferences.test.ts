import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { catalogItems, libraryCatalog } from './catalog';
import { prepareBuiltinItem, activeBuiltin } from './builtinSelection';
import { selectLibraryCandidates } from './candidates';
import { harmonizeLibraryParts } from './harmonize';
import type { SceneElement } from '../native/design';

const items = libraryCatalog.items.map(i => ({ id: i.id, name: i.name, elements: [{ id: 'art', type: 'rectangle', x: 0, y: 0, width: 80, height: 80 }] }));
const get = (text: string) => selectLibraryCandidates(items, {}, text).map(i => i.libraryItemId);
function raw(id: string) {
  const item = catalogItems.get(id)!, pack = libraryCatalog.packs.find(p => p.id === item.packId)!;
  return { ...JSON.parse(readFileSync('public' + pack.url, 'utf8')).libraryItems[item.itemIndex], id };
}
it('retrieves specific cloud products and relevant general artwork without recasting them as unrelated concepts', () => {
  expect(get('用 Google Cloud Workflows 和 VM Manager 编排任务')).toEqual(expect.arrayContaining(['lib-google-cloud-135','lib-google-cloud-138']));
  expect(get('AWS 架构含 Bedrock 和日志')).toContain('lib-aws-architecture-155');
  expect(get('AWS 架构含 Bedrock 和日志')).toContain('lib-aws-architecture-50');
  expect(get('画一个机器学习模型')).toContain('lib-it-9');
  expect(get('画用户服务和数据模型')).not.toContain('lib-aws-architecture-34');
  expect(get('AI Agent 推理工作流')).not.toContain('lib-aws-architecture-145');
  expect(get('数据同步使用 AWS DataSync Agent')).toContain('lib-aws-architecture-145');
  expect(get('文档进入数据库')).toEqual(expect.arrayContaining(['lib-software-architecture-4', 'lib-software-architecture-1']));
});
it('removes exact external catalogue captions from new packs, leaving artwork and source unchanged', () => {
  for (const id of ['lib-developer-icons-1', 'lib-architecture-6']) {
    const original = raw(id), snapshot = structuredClone(original), prepared = prepareBuiltinItem(original);
    expect(prepared.elements.length).toBeLessThan(original.elements.length);
    expect(prepared.elements.some((e: SceneElement) => e.type !== 'text')).toBe(true);
    expect(original).toEqual(snapshot);
  }
  expect(activeBuiltin('lib-aws-architecture-241')).toBe(false); // Empty region template.
});
it('tints a reviewed coloured component without filling white cutouts or altering the source', () => {
  const source = raw('lib-software-architecture-1').elements as SceneElement[], snapshot = structuredClone(source);
  const parts = [{ id: 'anchor', type: 'rectangle', strokeColor: 'transparent' }, ...source];
  const tinted = harmonizeLibraryParts(parts, source, 'lib-software-architecture-1', { strokeColor: '#355f99', backgroundColor: '#dceaff' });
  expect(tinted.some(e => e.backgroundColor === '#dceaff')).toBe(true);
  source.forEach((e, i) => { if (e.backgroundColor === '#ffffff') expect(tinted[i + 1].backgroundColor).toBe('#ffffff'); });
  expect(source).toEqual(snapshot);
  expect(harmonizeLibraryParts(parts, source, 'lib-logos-25', { strokeColor: '#ff0000' })).toBe(parts);
});
