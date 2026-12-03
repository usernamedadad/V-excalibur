import { expect, it } from 'vitest';
import { catalogItems,libraryCatalog } from './catalog';
import { selectLibraryCandidates } from './candidates';
import { designLibraryItemSchema } from './metadata';
import { nativeLibraryContext } from '@/lib/server/nativeLibraryContext';

const geometry = [{ id: 'shape', type: 'rectangle', x: 0, y: 0, width: 80, height: 80 }];
const items = libraryCatalog.items.map(item => ({ id: item.id, name: item.name, elements: geometry }));
// These tests isolate legacy topic scope with archived references explicitly enabled.
// Default AI availability and compatibility are covered in referenceMaterials.test.ts.
const select = (prompt: string, retained: string[] = []) =>
  selectLibraryCandidates(items, {}, prompt, retained, { includeGeneric: true,includeArchived:true });

it('keeps useful general concepts while removing unrelated optional packs from an unfamiliar subject', () => {
  const result = select('绘制城市应急响应架构，包含事件发现、指挥调度、现场救援和物资保障');
  const ids = result.map(item => item.libraryItemId);
  expect(ids).toContain('lib-architecture-6');
  for (const id of ['lib-it-20', 'lib-it-17', 'lib-software-architecture-1']) expect(ids).not.toContain(id);
  expect(ids).not.toContain('lib-it-4'); expect(ids).not.toContain('lib-it-25');
  expect(ids.some(id => id.startsWith('lib-wireframe-') && id !== 'lib-wireframe-41')).toBe(false);
  expect(ids.some(id => /lib-(aws|azure|kubernetes|developer-icons)-/.test(id))).toBe(false);
  expect(result.length).toBeLessThan(50);
});
it('opens multiple contextual vocabularies without requiring literal catalogue names', () => {
  const result = select('电商微服务技术架构，包含接入层、核心服务、基础设施与存储');
  expect(result.map(item => item.name)).toEqual(expect.arrayContaining(['Docker', 'Kafka', 'Kubernetes', 'MySQL', 'Database']));
  expect(select('设计包含密码、输入框和下拉框的界面原型').some(item => item.libraryItemId === 'lib-wireframe-1')).toBe(true);
  expect(select('绘制 Kubernetes 集群的服务发现').some(item => item.libraryItemId === 'lib-kubernetes-12')).toBe(false);
  expect(select('绘制 Azure 云架构').some(item => item.libraryItemId === 'lib-azure-9')).toBe(false);
});
it('leaves low-value basic variants for self-drawing while retaining specific cloud references', () => {
  expect(selectLibraryCandidates(items,{},'画一个 Sound 图标').some(item => item.libraryItemId === 'lib-it-4')).toBe(false);
  expect(selectLibraryCandidates(items,{},'展示禁用的复选框').some(item => item.libraryItemId === 'lib-wireframe-47')).toBe(false);
  expect(select('绘制 Key Vault').some(item => item.libraryItemId === 'lib-azure-0')).toBe(false);
  expect(select('绘制 Azure Key Vault').some(item => item.libraryItemId === 'lib-azure-0')).toBe(false);
});
it('chooses reviewed generic symbols while keeping file variants semantically separate', () => {
  const result = select('整理云文件与普通云服务、文件搜索和搜索入口');
  expect(result.find(item => item.name === 'Cloud silhouette')?.libraryItemId).toBe('lib-it-17');
  expect(result.find(item => item.name === 'Cloud file')?.appearance).toContain('纸张');
  expect(result.find(item => item.name === 'Magnifying glass')?.libraryItemId).toBe('lib-wireframe-41');
  expect(result.find(item => item.name === 'Search file')?.libraryItemId).toBe('lib-developer-icons-14');
  expect(select('API Gateway 连接业务服务').some(item => item.libraryItemId === 'lib-it-40')).toBe(false);
});
it('preserves personal preferences, existing scene IDs and original library data', () => {
  const before = structuredClone(items);
  const metadata = { 'lib-it-4': { name: '我的素材', aliases: [], preferred: true, updatedAt: 1 } };
  expect(selectLibraryCandidates(items, metadata, '绘制应急响应').some(item => item.libraryItemId === 'lib-it-4')).toBe(true);
  const retained = select('调整当前图的颜色', ['lib-azure-9', 'lib-developer-icons-9']);
  expect(retained.map(item => item.libraryItemId)).toContain('lib-developer-icons-9');
  expect(retained.map(item => item.libraryItemId)).not.toContain('lib-azure-9');
  expect(items).toEqual(before);
});
it('does not expose specific file, chart, media or security tools merely because a broad architecture mentions authentication', () => {
  const ids = select('微服务架构，API 网关负责鉴权，业务包含用户、商品、订单、支付与库存服务').map(item => item.libraryItemId);
  expect(ids).toEqual(expect.arrayContaining(['lib-architecture-6', 'lib-it-20', 'lib-software-architecture-1']));
  expect(ids).not.toEqual(expect.arrayContaining(['lib-it-0', 'lib-it-1', 'lib-it-2', 'lib-it-25']));
  for (const id of ['lib-it-0', 'lib-it-1', 'lib-it-2', 'lib-it-3', 'lib-it-7', 'lib-it-14', 'lib-it-15', 'lib-it-25', 'lib-wireframe-41']) {
    expect(ids).not.toContain(id);
  }
  expect(select('设计文件管理器，包含文档、文件夹、图片和搜索').map(item => item.libraryItemId))
    .toEqual(expect.arrayContaining(['lib-it-0', 'lib-it-1', 'lib-it-2', 'lib-wireframe-41']));
  expect(select('画柱状图和饼图统计报表').map(item => item.libraryItemId))
    .toEqual(expect.arrayContaining(['lib-it-14', 'lib-it-15']));
  expect(select('画一个密钥和邮件发送过程').map(item => item.libraryItemId))
    .toEqual(expect.arrayContaining(['lib-it-25', 'lib-it-3']));
});
it('round-trips factual appearance through the public schema and server table', () => {
  const candidates = select('绘制一个普通人物和云文件');
  candidates.forEach(item => expect(designLibraryItemSchema.parse(item)).toEqual(item));
  const table = nativeLibraryContext(candidates);
  expect(table).toHaveProperty('columns');
  if (!('columns' in table)) throw new Error('Expected packed table');
  const unpacked = table.rows.map(row => Object.fromEntries(table.columns.flatMap((key, i) => row[i] === null ? [] : [[key, row[i]]])));
  expect(unpacked).toEqual(candidates);
});

it.each(['新员工入职准备看板，账号开通、设备领取、资料学习和团队见面',
  '周末露营准备，营地、装备、餐饮和天气安全', '课堂学习指南，预习、阅读和复习'])('does not offer unrelated technical stock art to %s', prompt => {
  const ids = select(prompt).map(item => item.libraryItemId);
  for (const id of ['lib-it-17', 'lib-software-architecture-1', 'lib-it-20', 'lib-it-21']) expect(ids).not.toContain(id);
  expect(ids).toContain('lib-architecture-6');
  expect(select('绘制微服务技术架构').map(item => item.libraryItemId))
    .toEqual(expect.arrayContaining(['lib-it-17', 'lib-software-architecture-1', 'lib-it-20', 'lib-it-21']));
});

it('keeps explicit, retained and preferred technical materials available outside their usual domain', () => {
  expect(select('画一朵云和一个数据库').map(item => item.libraryItemId)).toEqual(expect.arrayContaining(['lib-it-17', 'lib-software-architecture-1']));
  expect(select('调整卡片颜色', ['lib-it-17', 'lib-software-architecture-1']).map(item => item.libraryItemId))
    .toEqual(expect.arrayContaining(['lib-it-17', 'lib-software-architecture-1']));
  const metadata = { 'lib-it-20': { name: '我的服务器', aliases: [], preferred: true, updatedAt: 1 } };
  expect(selectLibraryCandidates(items, metadata, '准备看板').some(e => e.libraryItemId === 'lib-it-20')).toBe(true);
});

it('offers vector-storage and model vocabulary for retrieval concepts without requiring literal asset names', () => {
  for (const prompt of ['解释 RAG 的离线索引与在线检索', '文档分块、向量化、入库，再检索与生成回答', 'Explain retrieval augmented generation']) {
    const ids = select(prompt).map(item => item.libraryItemId);
    expect(ids).toContain('lib-software-architecture-1');
    expect(ids).toContain('lib-it-9');
    expect(ids).not.toContain('lib-it-16');
  }
});

it('does not make arbitrary technical symbols universal suggestions for unrelated knowledge subjects', () => {
  for (const prompt of ['咖啡萃取知识图', '介绍雨林中的食物关系', '比较印象派和立体主义']) {
    const ids = select(prompt).map(item => item.libraryItemId);
    for (const id of ['lib-it-10', 'lib-it-11', 'lib-it-16', 'lib-it-24', 'lib-it-30', 'lib-it-44', 'lib-architecture-8']) expect(ids).not.toContain(id);
  }
  expect(select('画一个防火墙和计时器').map(item => item.libraryItemId)).not.toContain('lib-it-30');
  expect(select('画一个 BPMN 计时器事件').map(item => item.libraryItemId)).toContain('lib-it-30');
  expect(select('修改配色', ['lib-it-16', 'lib-it-30']).map(item => item.libraryItemId)).toEqual(expect.arrayContaining(['lib-it-16', 'lib-it-30']));
});

it.each(['画一个 RAG 离线索引和在线检索图', '为论文知识库解释资料处理过程',
  'Explain offline indexing and retrieval', 'Show corpus ingestion'])('offers both document objects and document collections for %s', prompt => {
  const candidates = select(prompt);
  expect(candidates.map(item => item.libraryItemId)).toEqual(expect.arrayContaining(['lib-it-0', 'lib-developer-icons-1']));
  expect(candidates.find(item => item.libraryItemId === 'lib-developer-icons-1')?.appearance).toContain('三张');
});

it.each(['光合作用知识图，不要画成软件系统架构', '展示乐队成员，别使用数据库或云服务',
  'Explain the water cycle without software architecture'])('does not retrieve a category from the excluded treatment in %s', prompt => {
  const ids = select(prompt).map(item => item.libraryItemId);
  for (const id of ['lib-it-17', 'lib-software-architecture-1', 'lib-it-20', 'lib-tool-logos-0']) expect(ids).not.toContain(id);
});

it('preserves requested subjects, personal preferences and existing scene materials across exclusions', () => {
  expect(select('不要漏掉数据库，也不要删除文档').map(item => item.libraryItemId))
    .toEqual(expect.arrayContaining(['lib-software-architecture-1', 'lib-it-0']));
  expect(select('不要使用服务器，保留已有图案', ['lib-it-20']).map(item => item.libraryItemId)).toContain('lib-it-20');
  expect(select('不要使用云服务，但是需要数据库').map(item => item.libraryItemId)).toContain('lib-software-architecture-1');
  expect(select('Explain plants without software architecture. Include a database as a reference').map(item => item.libraryItemId)).toContain('lib-software-architecture-1');
  expect(select('Explain plants without software architecture but include a database as a reference').map(item => item.libraryItemId)).toContain('lib-software-architecture-1');
  const metadata = { 'lib-it-20': { name: '服务器', aliases: [], preferred: true, updatedAt: 1 } };
  expect(selectLibraryCandidates(items, metadata, '不用服务器').map(item => item.libraryItemId)).toContain('lib-it-20');
});

it('keeps precise product material available and distinguishes document collections from mixed sources', () => {
  expect(select('画一个 TensorFlow').map(item => item.libraryItemId)).toContain('lib-logos-25');
  const candidates = select('画一个 RAG 离线索引和在线检索图');
  expect(candidates.find(item => item.libraryItemId === 'lib-data-sources-2')?.appearance).toContain('HTTP');
  expect(select('普通微服务系统架构').map(item => item.libraryItemId)).not.toContain('lib-developer-icons-1');
});

it('names the two actual phone drawings precisely without treating arbitrary equipment as a phone', () => {
  for (const prompt of ['画一个维修设备', '画一个 Device', '画一个终端']) {
    expect(select(prompt).map(item => item.libraryItemId)).not.toContain('lib-architecture-8');
    expect(select(prompt).map(item => item.libraryItemId)).not.toContain('lib-it-22');
  }
  const phones = selectLibraryCandidates(items, {}, '使用素材库里的智能手机图案');
  const plain = phones.find(item => item.libraryItemId === 'lib-architecture-8');
  const circled = phones.find(item => item.libraryItemId === 'lib-it-22');
  expect(plain?.name).toBe('Smartphone');
  expect(circled?.name).toBe('Smartphone in circle');
  expect(plain?.appearance).toContain('Home 键');
  expect(plain?.appearance).toContain('已移除');
  expect(plain?.aliases).not.toContain('设备');
  expect(plain?.aliases).not.toContain('终端');
  expect(catalogItems.get('lib-architecture-8')?.name).toBe('Smartphone');
  expect(selectLibraryCandidates(items, {}, '调整已有图', ['lib-architecture-8']).map(item => item.libraryItemId))
    .toContain('lib-architecture-8');
});
