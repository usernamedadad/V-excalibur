import { expect, it } from 'vitest';
import { requestedConnection } from './requestedConnections';
import type { NativeSkeleton } from './protocol';

const nodes: NativeSkeleton[] = [
  { id: 'visitors', type: 'rectangle', x: 0, y: 0, width: 900, height: 160, children: ['client'] },
  { id: 'entry', type: 'rectangle', x: 0, y: 220, width: 900, height: 130, children: ['shared'] },
  { id: 'services', type: 'rectangle', x: 0, y: 410, width: 900, height: 160, children: ['service'] },
  { id: 'client', type: 'rectangle', x: 30, y: 40, width: 100, height: 60, label: { text: '移动端' } },
  { id: 'shared', type: 'rectangle', x: 500, y: 250, width: 150, height: 60, label: { text: 'API Gateway（网关）' } },
  { id: 'service', type: 'rectangle', x: 100, y: 450, width: 100, height: 60, label: { text: '业务服务' } },
];
const requirement = '移动端通过双向箭头连接网关';
const arrow: NativeSkeleton = { id: 'requested', type: 'arrow', x: 0, y: 0, startArrowhead: 'arrow',
  connection: { start: { id: 'client', side: 'bottom' }, end: { id: 'shared', side: 'top' }, evidence: requirement } };

it('does not accept missing quotes, invented prose, generic layout slogans or unrelated endpoint evidence', () => {
  const byId = new Map(nodes.map(node => [node.id, node]));
  expect(requestedConnection(arrow, requirement, byId)).toBe(true);
  expect(requestedConnection(arrow, '绘制一个分层架构', byId)).toBe(false);
  expect(requestedConnection({ ...arrow, connection: { ...arrow.connection!, evidence: '主业务链路清楚' } }, '主业务链路清楚', byId)).toBe(false);
  const unrelated = { ...arrow, connection: { ...arrow.connection!, start: { id: 'service', side: 'bottom' as const }, end: { id: 'services', side: 'top' as const } } };
  expect(requestedConnection(unrelated, requirement, byId)).toBe(false);
});
