import { expect, it } from 'vitest';
import { managedMermaidSource, mermaidColorPolicy, requestsMermaidColors, withMermaidColorPolicy } from './mermaidColorPolicy';
import { mermaidResult } from './server/mermaidRequest';

const colorful = 'flowchart LR\nA[客户端]:::blue --> B[订单]:::green\nclassDef blue fill:#dcecff,stroke:#3974b6\nclassDef green fill:rgb(20,100,40),stroke:#32846c,stroke-width:2px';

it('delegates a new AI palette to the renderer and preserves topology, labels and non-color styles', () => {
  const managed = withMermaidColorPolicy(colorful);
  expect(mermaidColorPolicy(managed)).toBe('managed');
  const rendered = managedMermaidSource(managed);
  expect(rendered).toContain('A[客户端]:::blue --> B[订单]:::green');
  expect(rendered).toContain('classDef green stroke-width:2px');
  expect(rendered).not.toMatch(/fill:|stroke:/);
  expect(colorful).toContain('fill:#dcecff');
  expect(managedMermaidSource(rendered)).toBe(rendered);
});

it('retains explicit user colors and leaves legacy/imported code untouched', () => {
  const explicit = colorful.replace('flowchart LR', 'flowchart LR\n%% AutoFlow colors: preserve');
  expect(managedMermaidSource(explicit)).toBe(explicit);
  expect(managedMermaidSource(colorful)).toBe(colorful);
  expect(mermaidColorPolicy(withMermaidColorPolicy(colorful, colorful))).toBe('preserve');
  expect(mermaidColorPolicy(withMermaidColorPolicy(colorful, withMermaidColorPolicy(colorful)))).toBe('managed');
});

it('supports inline statements and quoted label text without deleting relations', () => {
  const code = withMermaidColorPolicy('flowchart TD\nA["style fake fill:red; classDef text"] --> B[结束]\nstyle A fill:#ff0000,color:white,stroke-width:3px;B --> C\nlinkStyle 0 stroke:#ff0000,stroke-dasharray:5\\,5');
  const render = managedMermaidSource(code);
  expect(render).toContain('A["style fake fill:red; classDef text"] --> B[结束]');
  expect(render).toContain('style A stroke-width:3px;B --> C');
  expect(render).toContain('linkStyle 0 stroke-dasharray:5\\,5');
});

it('keeps title metadata and diagram type readable with one stable color-policy marker', () => {
  const code = '%% AutoFlow title: "示例"\nflowchart LR\nA --> B';
  const tagged = withMermaidColorPolicy(code);
  expect(tagged.startsWith('%% AutoFlow title: "示例"\nflowchart LR\n%% AutoFlow colors: managed')).toBe(true);
  expect(withMermaidColorPolicy(tagged)).toBe(tagged);
});

it('preserves literal user color requirements when the model forgets its color-policy marker', () => {
  const prompt = '正常节点使用浅绿色填充和绿色描边，异常告警节点使用浅红色填充和红色描边';
  const result = mermaidResult(colorful, prompt, {});
  expect(mermaidColorPolicy(result.mermaid_code)).toBe('preserve');
  expect(managedMermaidSource(result.mermaid_code)).toBe(result.mermaid_code);
  expect(requestsMermaidColors('Use #5E76D0 for the gateway')).toBe(true);
  expect(requestsMermaidColors('Use red for errors')).toBe(true);
  expect(requestsMermaidColors('用色彩模式绘制一张三列对比图')).toBe(false);
  expect(requestsMermaidColors('白色背景、柔和的彩色分区')).toBe(false);
});
