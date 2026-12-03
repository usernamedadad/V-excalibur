import { expect, it } from 'vitest';
import { isReferenceMaterial, referenceMaterialCandidates } from './referenceMaterials';
import type { DesignLibraryItem } from './metadata';
import { libraryCatalog } from './catalog';
import { selectLibraryCandidates } from './candidates';

const material = (libraryItemId: string, name: string, aliases: string[] = []): DesignLibraryItem =>
  ({ libraryItemId, name, aliases, width: 80, height: 80 });
const source = [material('lib-it-20', 'Server', ['服务器']), material('lib-architecture-6', 'User', ['用户']),
  material('lib-architecture-8', 'Device', ['设备']), material('lib-it-17', 'Cloud', ['云服务']),
  material('lib-logos-25', 'TensorFlow'), material('lib-data-sources-1', 'Kafka'), material('lib-tool-logos-0', 'MySQL')];

it('offers matching ordinary subjects without treating a generic device as a phone or adding unrelated products', () => {
  expect(referenceMaterialCandidates(source, '用户通过设备访问服务器和云服务').map(item => item.name))
    .toEqual(['Server','User','Cloud']);
  expect(source).toHaveLength(7);
});
it('preserves existing instances, a preferred generic symbol and personal artwork without renaming or mutating them', () => {
  const personal = material('personal-control', '我的人物');
  const items = [...source, personal], before = structuredClone(items);
  const result = referenceMaterialCandidates(items, '调整布局', {
    'lib-architecture-6': { name: 'User', aliases: [], preferred: true, updatedAt: 1 },
  }, ['lib-it-20']);
  expect(result.map(item => item.libraryItemId)).toEqual(expect.arrayContaining(['lib-it-20', 'lib-architecture-6', 'personal-control']));
  expect(items).toEqual(before);
});
it('allows an explicit request for a stock symbol without making a nearby clause an instruction to retain all symbols', () => {
  const result = referenceMaterialCandidates(source, '用户提交请求，使用素材库里的 Server 图案');
  expect(result.map(item => item.libraryItemId)).toContain('lib-it-20');
  expect(result.map(item => item.libraryItemId)).toContain('lib-architecture-6'); // User is independently relevant, not retained by the stock clause.
  expect(result.map(item => item.libraryItemId)).not.toContain('lib-it-17');
  expect(referenceMaterialCandidates([material('lib-it-20', 'Server')], '使用素材库里的服务器图案')).toHaveLength(1);
});
it('retains useful authored depictions as well as product references', () => {
  for (const id of ['lib-logos-25', 'lib-it-40', 'lib-people-4', 'lib-it-0', 'lib-developer-icons-1','lib-software-architecture-1','lib-it-24'])
    expect(isReferenceMaterial(id)).toBe(true);
  for (const id of ['lib-people-0', 'lib-data-sources-2', 'lib-azure-0', 'lib-kubernetes-12'])
    expect(isReferenceMaterial(id)).toBe(false);
});

const geometry = [{ type: 'rectangle', x: 0, y: 0, width: 80, height: 80 }];
const allItems = libraryCatalog.items.map(item => ({ id: item.id, name: item.name, elements: geometry }));

it('offers accurate ordinary artwork without introducing unrelated named products', () => {
  const prompt = '系统架构：User、Device、Server、Cloud、Database，包含 TensorFlow、Kafka、MySQL';
  const actual = selectLibraryCandidates(allItems, {}, prompt).map(item => item.libraryItemId);
  const previous = selectLibraryCandidates(allItems, {}, prompt, [], { includeGeneric: true,includeArchived:true }).map(item => item.libraryItemId);
  for (const id of ['lib-architecture-6', 'lib-it-20', 'lib-it-17', 'lib-software-architecture-1']) {
    expect(previous).toContain(id);
    expect(actual).toContain(id);
  }
  expect(actual).not.toContain('lib-architecture-8'); // Device depicts a phone, not arbitrary equipment.
  expect(actual).toEqual(expect.arrayContaining(['lib-logos-25', 'lib-tool-logos-0']));
  expect(selectLibraryCandidates(allItems, {}, '画一个 Kafka').some(item => item.name === 'Kafka')).toBe(true);
  const rag = selectLibraryCandidates(allItems, {}, '画一个 RAG 离线索引和在线检索图').map(item => item.libraryItemId);
  expect(rag).toContain('lib-it-0');expect(rag).toContain('lib-developer-icons-1');
  expect(rag).not.toContain('lib-data-sources-2');
});

it('supplies appropriate objects for the actual ecommerce request without choosing a vendor for its databases', () => {
  const prompt = '绘制一张电商微服务架构图：Web、移动端和第三方应用通过 API 网关访问用户、商品、订单、支付、库存五个服务，每个服务有独立数据库，服务间通过 MQ 和 HTTP/gRPC 通信。';
  const actual = selectLibraryCandidates(allItems, {}, prompt);
  const ids = actual.map(item => item.libraryItemId);
  for(const id of ['lib-architecture-6', 'lib-software-architecture-1', 'lib-it-21', 'lib-architecture-8'])expect(ids).toContain(id);
  for (const name of ['MySQL', 'Slack', 'Docker', 'GitHub', 'GraphQL', 'Kubernetes', 'Server', 'Cloud'])
    expect(actual.some(item => item.name === name)).toBe(false);
});

it('distinguishes requested brands, depiction-specific objects and mixed-role concepts across subjects', () => {
  expect(selectLibraryCandidates(allItems, {}, '解释 RAG 离线索引与在线检索').map(item => item.libraryItemId))
    .toEqual(expect.arrayContaining(['lib-developer-icons-1','lib-software-architecture-1']));
  expect(selectLibraryCandidates(allItems, {}, '画 TensorFlow 和 MySQL 的产品介绍').map(item => item.libraryItemId))
    .toEqual(expect.arrayContaining(['lib-logos-25', 'lib-tool-logos-0']));
  const ordinary = selectLibraryCandidates(allItems, {}, '员工入职，领取设备并阅读资料');
  expect(ordinary.some(item => item.libraryItemId === 'lib-architecture-6')).toBe(true);
  expect(ordinary.some(item => item.libraryItemId === 'lib-architecture-8')).toBe(false);
});

it('honours explicit stock selection, preferred and existing generic artwork in the actual selector', () => {
  expect(selectLibraryCandidates(allItems, {}, '使用素材库里的 Server 图案').map(item => item.libraryItemId)).toContain('lib-it-20');
  expect(selectLibraryCandidates(allItems, {}, '调整布局', ['lib-it-20']).map(item => item.libraryItemId)).toContain('lib-it-20');
  const metadata = { 'lib-architecture-6': { name: 'User', aliases: [], preferred: true, updatedAt: 1 } };
  expect(selectLibraryCandidates(allItems, metadata, '画流程').map(item => item.libraryItemId)).toContain('lib-architecture-6');
  expect(referenceMaterialCandidates(source, '不要使用素材库里的 Server 图案').map(item => item.libraryItemId)).not.toContain('lib-it-20');
});
