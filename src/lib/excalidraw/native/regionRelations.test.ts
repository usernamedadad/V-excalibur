import { expect, it } from 'vitest';
import { inspectRegionRelations, projectRegionRelations, stackedRegions } from './regionRelations';
import { skeletonSchema } from './protocol';
import type { SceneElement } from './design';
const rect = (id: string, x: number, y: number, width: number, height: number, children?: string[]): SceneElement =>
  ({ id, type: 'rectangle', x, y, width, height, strokeColor: '#555', ...(children ? { children } : {}) });
const regions = [rect('access', 0, 0, 900, 140, ['client', 'gateway']), rect('services', 0, 200, 900, 140, ['order', 'pay']),
  rect('support', 0, 400, 900, 140, ['cache']), rect('storage', 0, 600, 900, 140, ['db'])];
const nodes = [rect('client', 30, 40, 100, 50), rect('gateway', 300, 40, 100, 50), rect('order', 30, 240, 100, 50),
  rect('pay', 300, 240, 100, 50), rect('cache', 30, 440, 100, 50), rect('db', 30, 640, 100, 50)];
const edge = (id: string, from: string, to: string, evidence?: string): SceneElement => ({ id, type: 'arrow', x: 0, y: 0,
  connection: { start: { id: from, side: 'bottom' }, end: { id: to, side: 'top' }, ...(evidence ? { evidence } : {}) } });
const board = (...edges: SceneElement[]) => [...regions, ...nodes, ...edges];
const prompt = '绘制分层系统架构图，主业务链路清楚。';
it('distinguishes short region-level presentation from guessed per-node dependencies', () => {
  expect(inspectRegionRelations(board(edge('a', 'access', 'services'), edge('b', 'order', 'pay')), prompt)).toEqual([]);
  expect(inspectRegionRelations(board(edge('a', 'order', 'cache'), edge('b', 'order', 'db')), prompt).map(i => i.id)).toEqual(['a', 'b']);
});
it('does not permit skipping a panel even when endpoints are region rectangles', () => {
  expect(inspectRegionRelations(board(edge('a', 'services', 'storage')), prompt)[0].reason).toContain('skips');
});
it('honors a quoted actual endpoint interaction but rejects absent or generic model evidence', () => {
  const requirement = '订单服务读取数据库';
  const named = board(edge('a', 'order', 'db', requirement)).map(element => ({ ...element,
    ...(element.id === 'order' ? { label: { text: '订单服务' } } : element.id === 'db' ? { label: { text: '数据库' } } : {}) }));
  expect(inspectRegionRelations(named, `${prompt}${requirement}`)).toEqual([]);
  expect(inspectRegionRelations(board(edge('a', 'order', 'db', requirement)), prompt)).toHaveLength(1);
  expect(inspectRegionRelations(board(edge('a', 'order', 'db', '主业务链路清楚')), prompt)).toHaveLength(1);
});
it.each(['绘制员工报销泳道图', '绘制审批流程图', '绘制下单时序图', '绘制商城ER图', 'Draw an ER diagram',
  'Draw a class diagram', '绘制审批流程', '数据流关系', '展示所有依赖', '保持节点与关系'])('preserves formal/exact relationships for %s', request => {
  expect(inspectRegionRelations(board(edge('a', 'order', 'db')), request)).toEqual([]);
});
it('does not mistake cards, illustrated groups or a two-column board for stacked overview regions', () => {
  expect(stackedRegions(nodes)).toEqual([]);
  expect(inspectRegionRelations([rect('a', 0, 0, 400, 300), rect('b', 450, 0, 400, 300), rect('c', 0, 350, 400, 300),
    edge('e', 'a', 'c')], '露营准备指南')).toEqual([]);
});
it('uses geometry conservatively when clear region membership is omitted', () => {
  const noMembership = regions.map(region => { const value = { ...region }; delete value.children; return value; });
  expect(inspectRegionRelations([...noMembership, ...nodes, edge('a', 'order', 'db')], prompt)).toHaveLength(1);
});
it('does not impose a business-specific rule or a fixed number of layers', () => {
  const renamed = board(edge('e', 'order', 'db')).map(e => ({ ...e, label: { text: '工厂中的设备、调度、共享资源' } }));
  expect(inspectRegionRelations(renamed, '绘制工业生产系统的分层概览')).toHaveLength(1);
});
it('projects optional cross-region links without rejecting the drawing or moving its subjects', () => {
  const source = board(edge('a', 'gateway', 'order'), edge('b', 'gateway', 'pay'), edge('c', 'order', 'db'))
    .map(element => skeletonSchema.parse(element));
  const result = projectRegionRelations(source, prompt)!;
  expect(result.summary).toEqual({ aggregated: 2, omitted: 1 });
  expect(result.elements.filter(e => e.type === 'arrow')).toHaveLength(1);
  expect(result.elements.find(e => e.id === 'a')?.connection).toMatchObject({ start: { id: 'gateway' }, end: { id: 'services' } });
  expect(result.elements.filter(e => e.type !== 'arrow')).toEqual(source.filter(e => e.type !== 'arrow'));
});
it('does not bypass the entire overview merely because the prompt includes an interaction verb', () => {
  const source = board(edge('a', 'order', 'db')).map(element => skeletonSchema.parse(element));
  expect(projectRegionRelations(source, `${prompt}相邻层连接，同层双向连接。`)?.summary.omitted).toBe(1);
  expect(projectRegionRelations(source, `${prompt}完整依赖图，订单服务读取数据库。`)).toBeUndefined();
  expect(projectRegionRelations(source, `${prompt}完整显示订单服务读取数据库的关系。`)).toBeUndefined();
});
it('reuses an existing short boundary link instead of adding a duplicate and removes outgoing edges from panel membership', () => {
  const source = board(edge('short', 'services', 'support'), edge('detail', 'order', 'cache'))
    .map(element => skeletonSchema.parse(element.id === 'services' ? { ...element, children: ['order', 'pay', 'short', 'detail'] } : element));
  const result = projectRegionRelations(source, prompt)!;
  expect(result.elements.filter(e => e.type === 'arrow').map(e => e.id)).toEqual(['short']);
  expect(result.elements.find(e => e.id === 'services')?.children).toEqual(['order', 'pay']);
});
