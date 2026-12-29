import { expect, it } from 'vitest';
import { extractMermaidCode, sanitizeMermaidCode } from './mermaidUtils';
it('keeps comparison grid source and translates only block class suffixes', () => {
  const code = 'block-beta\ncolumns 2\na["literal :::red"]:::red\nb["B"]';
  expect(sanitizeMermaidCode(code)).toBe('block-beta\ncolumns 2\na["literal :::red"]\nclass a red\nb["B"]');
  expect(extractMermaidCode('```mermaid\n' + code + '\n```')).toBe(code);
});
it('disambiguates unreferenced block containers without renaming referenced nodes', () => {
  const code = 'block-beta\ncolumns 1\nblock:note:1\nnote["说明"]\nend';
  expect(sanitizeMermaidCode(code)).toBe(code.replace('block:note:', 'block:note_group:'));
  expect(sanitizeMermaidCode(code + '\nnote --> other')).toBe(code + '\nnote --> other');
});
it('cuts the orphan closing fence and self-commentary reported by the user', () => {
  expect(extractMermaidCode('flowchart LR\nAI -->|旁路能力| BE```Wait, I need to comply with the request'))
    .toBe('flowchart LR\nAI --> |旁路能力| BE');
});
it('preserves quoted backticks and extracts complete fenced diagrams', () => {
  expect(extractMermaidCode('flowchart LR\nA["literal ``` text"] --> B')).toContain('literal ``` text');
  expect(extractMermaidCode('说明\n```mermaid\nsequenceDiagram\nA->>B: 请求\n```\n解释')).toBe('sequenceDiagram\nA->>B: 请求');
  expect(extractMermaidCode('```mermaid flowchart LR\nA --> B```')).toBe('flowchart LR\nA --> B');
});
it('preserves title metadata without retaining trailing prose', () => {
  const result = extractMermaidCode('%% AutoFlow title: "技术栈"\nflowchart TD\nA --> B```Wait');
  expect(result).toContain('技术栈'); expect(result).toContain('A --> B'); expect(result).not.toContain('Wait');
});

it('converts block pipe labels without changing flowcharts or quoted node text', () => {
  expect(sanitizeMermaidCode('block-beta\nA -->|REST/JSON| B')).toContain('A -- "REST/JSON" --> B');
  expect(sanitizeMermaidCode('flowchart LR\nA -->|REST/JSON| B')).toContain('|REST/JSON|');
  expect(sanitizeMermaidCode('block-beta\nA["literal -->|value| B"]')).toContain('literal -->|value| B');
});

it('quotes flowchart labels with special punctuation and rewrites bare reserved end node ids', () => {
  const sanitized = sanitizeMermaidCode('flowchart TD\nA[Gateway (HTTP:80)] --> end[Done]\nend --> B[Log]');
  expect(sanitized).toContain('A["Gateway (HTTP:80)"]');
  expect(sanitized).toContain('endNode[Done]');
  expect(sanitized).toContain('endNode --> B[Log]');
  expect(sanitizeMermaidCode('flowchart TD\nsubgraph S1\nA --> B\nend')).toContain('\nend');
});
