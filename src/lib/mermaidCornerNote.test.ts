import { expect, it } from 'vitest';
import { mermaidCornerNote } from './mermaidCornerNote';
import { extractMermaidCode, sanitizeMermaidCode } from './mermaidUtils';

it('preserves the note through extraction and normalization without creating graph nodes', () => {
  const code = '%% AutoFlow title: "绯荤粺"\nflowchart TD\n%% AutoFlow corner-note: "AI 杈呭姪"\nA --> B';
  expect(mermaidCornerNote(sanitizeMermaidCode(extractMermaidCode(code)))).toBe('AI 杈呭姪');
});
it('ignores invalid metadata and does not invent a label', () => {
  expect(mermaidCornerNote('flowchart TD\nA["right corner"]')).toBeUndefined();
  expect(mermaidCornerNote('%% AutoFlow corner-note: {"html":"bad"}')).toBeUndefined();
});
it('preserves a note before the header and never mistakes subgraph for graph', () => {
  const raw = '%% AutoFlow title: "系统"\n%% AutoFlow corner-note: "辅助"\nflowchart LR\nsubgraph Group["前端"]\nA\nend';
  const result = extractMermaidCode(raw);
  expect(result).toContain('flowchart LR\n%% AutoFlow corner-note: "辅助"');
  expect(result).toContain('subgraph Group');
  expect(extractMermaidCode('说明\nflowchart LR\nsubgraph Group\nA\nend').startsWith('flowchart LR')).toBe(true);
});
