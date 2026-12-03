import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { libraryCatalog } from './catalog';
import { selectLibraryCandidates } from './candidates';
import { libraryVisualProfile } from './visualStyle';
import { expandLibraryElements } from './instantiate';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';

const allItems = libraryCatalog.packs.flatMap(pack => JSON.parse(readFileSync(`public${pack.url}`, 'utf8')).libraryItems
  .map((item: { elements: Record<string, unknown>[] }, index: number) => ({ ...item, id: `lib-${pack.id}-${index}`,
    name: libraryCatalog.items.find(row => row.packId === pack.id && row.itemIndex === index)?.name })));
const select = (prompt: string) => selectLibraryCandidates(allItems, {}, prompt).map(item => item.libraryItemId);
const genericId = (index: number) => `lib-generic-illustrations-${index}`;

it('leaves ordinary illustrations to self-drawing unless existing or explicitly requested as stock', () => {
  const ids = select('Web、移动端和第三方应用通过 API 网关访问用户、商品、订单、支付、库存五个服务，每个服务有独立数据库');
  expect(ids.some(id=>id.startsWith('lib-generic-illustrations-'))).toBe(false);
  expect(ids).toContain('lib-architecture-6');
  expect(ids).not.toContain('lib-it-40');
  expect(select('绘制购物车结算流程')).not.toContain(genericId(0));
  expect(select('使用素材库里的购物车图案')).toContain(genericId(0));
  expect(selectLibraryCandidates(allItems,{},'修改原图',[genericId(0)]).map(i=>i.libraryItemId)).toContain(genericId(0));
});

it.each(['画一个 RAG 离线索引和在线检索图', '画一个用户登录流程图', '画一张 TensorFlow、Kafka 和 MySQL 的技术组件介绍图'])
('does not offer unrelated new illustrations for %s', prompt => {
  expect(select(prompt).some(id => id.startsWith('lib-generic-illustrations-'))).toBe(false);
});

it('leaves exact product references available', () => {
  const ids = select('画一张 TensorFlow、Kafka 和 MySQL 的技术组件介绍图');
  for (const name of ['TensorFlow', 'Kafka', 'MySQL']) {
    expect(ids.some(id => libraryCatalog.items.find(item => item.id === id)?.name === name)).toBe(true);
  }
});

it('inserts text-free native artwork and styles only its clone', () => {
  for (const item of allItems.filter(item => item.id.startsWith('lib-generic-illustrations-'))) {
    const original = structuredClone(item.elements);
    const profile = libraryVisualProfile(item.id, item.elements);
    expect(profile.adaptable).toBe(true);
    expect(profile.embeddedText).toBe(false);
    const parts = expandLibraryElements({ id: 'test', libraryItemId: item.id, x: 100, y: 100, width: 70, height: 70,
      strokeColor: '#3976b8', backgroundColor: '#e3efff' }, item.elements as unknown as ExcalidrawElement[], [0, 0, 96, 96]);
    expect(parts.slice(1).every(part => part.strokeColor === '#3976b8')).toBe(true);
    expect(parts.every(part => part.type !== 'image')).toBe(true);
    expect(item.elements).toEqual(original);
  }
});
