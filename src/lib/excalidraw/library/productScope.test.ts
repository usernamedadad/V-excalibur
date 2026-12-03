import { expect, it } from 'vitest';
import { mentionsProduct, productCandidateInScope } from './productScope';
import { libraryCatalog } from './catalog';
import { selectLibraryCandidates } from './candidates';

const art = [{ id: 'art', type: 'rectangle', x: 0, y: 0, width: 60, height: 60 }];
const items = libraryCatalog.items.map(i => ({ id: i.id, name: i.name, elements: art }));
const select = (prompt: string) => selectLibraryCandidates(items, {}, prompt);

it('excludes removed AWS packs from broad ecosystem requests', () => {
  const candidates = select('画一张 AWS 云架构图');
  expect(candidates.some(i=>/^lib-aws-(?:serverless-)?\d+$/.test(i.libraryItemId))).toBe(false);
  expect(candidates.map(i=>i.libraryItemId)).toEqual(expect.arrayContaining(['lib-aws-architecture-74','lib-aws-architecture-87','lib-aws-architecture-233']));
  expect(candidates.filter(i => /^AWS /.test(i.name)).length).toBeLessThan(25);
  expect(candidates.some(i => /Budgets|Cost Explorer|Migration Hub|Device Farm/.test(i.name))).toBe(false);
});
it('keeps removed products unavailable even when named', () => {
  for (const product of ['Region', 'AWS account', 'EC2 contents']) {
    expect(select('绘制 ' + product).some(i => i.name === 'AWS ' + product), product).toBe(false);
  }
  expect(select('用 AWS Device Farm 测试手机应用').some(i => i.name === 'AWS Device Farm')).toBe(true);
});
it('does not turn generic roles into cloud products', () => {
  expect(mentionsProduct({ name: 'Azure logo' }, '设计一个 Logo')).toBe(false);
  for (const name of ['AWS Scheduler', 'AWS Notebook', 'AWS Dashboard', 'AWS Config', 'Azure Functions', 'Google Cloud Workflows', 'Google Cloud VM Manager']) {
    expect(mentionsProduct({ name }, '用设备、服务器和代理安排 workflow，展示 notebook 和 dashboard')).toBe(false);
    expect(productCandidateInScope({ name }, '用设备、服务器和代理安排 workflow，展示 notebook 和 dashboard')).toBe(false);
  }
  expect(select('API 网关访问业务服务').some(i => i.name === 'AWS API Gateway')).toBe(false);
});
it('uses qualified vendor capabilities and keeps reviewed general illustrations', () => {
  const ids = select('RAG：文档进入向量数据库，机器学习模型检索并记录日志').map(i => i.libraryItemId);
  expect(ids).toEqual(expect.arrayContaining(['lib-software-architecture-4', 'lib-software-architecture-1', 'lib-it-9']));
  expect(select('Google Cloud Workflows 和 VM Manager').map(i => i.libraryItemId)).toEqual(expect.arrayContaining(['lib-google-cloud-135','lib-google-cloud-138']));
  expect(select('AWS 架构使用缓存和日志').some(i => i.name === 'AWS ElastiCache')).toBe(true);
  expect(select('普通架构使用缓存和日志').some(i => i.name === 'AWS ElastiCache')).toBe(false);
  expect(select('AWS 预算和费用分析').some(i => i.name === 'AWS Cost Explorer')).toBe(true);
  expect(select('Google Cloud 工作流编排').some(i => i.name === 'Google Cloud Workflows')).toBe(true);
});
it('keeps an existing instance or an explicit stock selection outside its normal topic', () => {
  const id = 'lib-logos-25';
  expect(selectLibraryCandidates(items, {}, '调整原图布局', [id]).some(i => i.libraryItemId === id)).toBe(true);
  expect(select('使用素材库里的 TensorFlow 图案').some(i => i.libraryItemId === id)).toBe(true);
});
it('keeps the curated identity when a downloaded pack uses unqualified product titles', () => {
  const rawNames: Record<string, string> = { 'lib-aws-serverless-0': 'Lambda', 'lib-aws-serverless-8': 'S3',
    'lib-aws-serverless-15': 'Kinesis', 'lib-aws-serverless-18': 'VTL-resolver', 'lib-aws-serverless-19': 'JavaScript-resolver' };
  const imported = items.map(i => rawNames[i.id] ? { ...i, name: rawNames[i.id] } : i);
  const broad = selectLibraryCandidates(imported, {}, '画一张 AWS 云架构图');
  expect(broad.some(i => /^(?:Kinesis|VTL-resolver|JavaScript-resolver)$/.test(i.name))).toBe(false);
  const named = selectLibraryCandidates(imported, {}, '用 Amazon S3 和 Lambda 处理文件');
  expect(named.filter(i => /(?:^| )Lambda$/.test(i.name))).toHaveLength(1);
  expect(named.filter(i => /(?:^| )S3$/.test(i.name))).toHaveLength(1);
  expect(named.every(i => /^AWS /.test(i.name))).toBe(true);
});
