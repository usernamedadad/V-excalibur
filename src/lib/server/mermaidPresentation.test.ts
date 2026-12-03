import { expect, it } from 'vitest';
import { attachRequestedCornerNote, mermaidPresentationGuidance, requestedCornerNote } from './mermaidPresentation';
import { mermaidCornerNote } from '../mermaidCornerNote';
it('keeps an explicit corner label exact, including replacement tokens', () => {
  const prompt = '技术栈图。右上角加一个独立小标签：「AI $1 辅助：qwen」，与主体隔开。';
  const source = '%% AutoFlow title: "系统"\nflowchart TD\nA --> B';
  const result = attachRequestedCornerNote(source, prompt);
  expect(mermaidCornerNote(result)).toBe('AI $1 辅助：qwen');
  expect(result).toContain('A --> B');
  expect(attachRequestedCornerNote(result, prompt)).toBe(result);
  expect(mermaidPresentationGuidance(prompt)).toContain('禁止 block-beta');
});
it('does not override comparison requests or invent labels from incidental text', () => {
  expect(mermaidPresentationGuidance('技术栈比较矩阵')).toBe('');
  expect(mermaidPresentationGuidance('技术栈改颜色', true)).toBe('');
  expect(mermaidPresentationGuidance('用思维导图整理架构图知识')).toBe('');
  expect(requestedCornerNote('AI 辅助：qwen')).toBeUndefined();
  expect(attachRequestedCornerNote('flowchart LR\nA --> B', '画流程图')).toBe('flowchart LR\nA --> B');
});
